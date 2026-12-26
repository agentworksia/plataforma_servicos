"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { FUSO } from "@/lib/format";
import { avisarAdminsDoBooking } from "@/lib/email/notificacoes";
import { avisarConclusao } from "@/lib/whatsapp/avisos";
import type { PaymentStatus } from "@/generated/prisma/enums";

export type ServicoState = { erro?: string } | undefined;

async function perfil(): Promise<{ id: string; status: string }> {
  const user = await requireRole("PROFISSIONAL");
  const p = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!p) throw new Error("Perfil de profissional não encontrado.");
  return p;
}

/** Dia do serviço em Brasília, comparado com hoje. `Booking.data` é date-only em UTC. */
function diaDoServicoJaChegou(data: Date): boolean {
  const emSP = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date());
  const doServico = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(data);
  return emSP >= doServico;
}

const PAGO: PaymentStatus[] = ["PAGO_RETIDO", "LIBERADO"];

export async function iniciarServico(_prev: ServicoState, formData: FormData): Promise<ServicoState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { erro: "Serviço inválido." };
  const { id: professionalId, status } = await perfil();
  // Não despacha conta suspensa/reprovada para a casa da cliente.
  if (status !== "APROVADA") {
    return { erro: "Sua conta não está ativa no momento. Fale com a plataforma." };
  }

  const b = await db.booking.findFirst({
    where: { id: bookingId, professionalId },
    select: { status: true, data: true, payment: { select: { status: true } } },
  });
  if (!b || b.status !== "AGENDADO") return { erro: "Só dá para iniciar um serviço agendado." };
  // Segunda trava, além do status: AGENDADO só nasce de cobrança paga, mas um ajuste
  // manual no banco não deve bastar para mandar alguém trabalhar de graça.
  if (!b.payment || !PAGO.includes(b.payment.status)) {
    return { erro: "O pagamento desta cliente ainda não foi confirmado. Não vá ao local." };
  }
  if (!diaDoServicoJaChegou(b.data)) {
    return { erro: "Este serviço é para outro dia. Dá para iniciar a partir da data marcada." };
  }

  await db.booking.update({ where: { id: bookingId }, data: { status: "EM_ANDAMENTO" } });

  revalidatePath(`/profissional/servicos/${bookingId}`);
  revalidatePath("/profissional");
  return undefined;
}

export async function concluirServico(_prev: ServicoState, formData: FormData): Promise<ServicoState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { erro: "Serviço inválido." };
  // Concluir NÃO é bloqueado por suspensão: negar fecharia a porta de pagamento de um
  // serviço já designado e pago que ela de fato executou. O repasse ainda passa pelo admin.
  const { id: professionalId } = await perfil();

  const b = await db.booking.findFirst({
    where: { id: bookingId, professionalId },
    select: {
      status: true,
      data: true,
      repasseProfissional: true,
      payout: { select: { id: true } },
      payment: { select: { status: true } },
    },
  });
  if (!b || (b.status !== "EM_ANDAMENTO" && b.status !== "AGENDADO")) {
    return { erro: "Este serviço não pode ser concluído agora." };
  }
  if (!b.payment || !PAGO.includes(b.payment.status)) {
    return { erro: "O pagamento desta cliente ainda não foi confirmado." };
  }
  // Concluir gera o repasse. Sem esta trava dava para fechar hoje um serviço marcado
  // para daqui a duas semanas e pôr o valor na fila de pagamento.
  if (!diaDoServicoJaChegou(b.data)) {
    return { erro: "Este serviço é para outro dia e ainda não pode ser concluído." };
  }

  const agora = new Date();
  const prazoDias = await getSettingNumber("PRAZO_LIBERACAO_REPASSE_DIAS", 2);
  const liberadoEm = new Date(agora.getTime() + prazoDias * 86_400_000);

  await db.$transaction([
    db.booking.update({ where: { id: bookingId }, data: { status: "CONCLUIDO", concluidoEm: agora } }),
    ...(b.payout
      ? []
      : [
          db.payout.create({
            data: { bookingId, professionalId, status: "PENDENTE", valor: b.repasseProfissional, liberadoEm },
          }),
        ]),
  ]);
  await avisarAdminsDoBooking(bookingId, "CONCLUIDO", "O repasse entrou na fila de pagamento.");
  await avisarConclusao(bookingId);

  revalidatePath(`/profissional/servicos/${bookingId}`);
  revalidatePath("/profissional");
  return undefined;
}
