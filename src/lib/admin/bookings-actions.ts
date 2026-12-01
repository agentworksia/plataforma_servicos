"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { atribuirProximaDaFila } from "@/lib/matching";
import { criarCobrancaDoAceite } from "@/lib/bookings/cobranca";
import { avisarDesignacao } from "@/lib/email/notificacoes";
import { HORAS_PARA_RECUSAR, prazoDeRecusa } from "@/lib/bookings/designacao";

export type AdminBookingState = { erro?: string; ok?: string } | undefined;

export async function reprocessarFila(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { erro: "Agendamento inválido." };

  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { status: true } });
  if (!b || b.status !== "AGUARDANDO_PROFISSIONAL") return { erro: "Só dá para reprocessar quem está aguardando." };

  const r = await atribuirProximaDaFila(bookingId);
  revalidatePath("/admin/agendamentos");
  return r.status === "OFERTA_ENVIADA" ? { ok: "Oferta enviada ao próximo da fila." } : { erro: "Nenhuma profissional elegível no momento." };
}

export async function atribuirManualmente(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  const professionalId = String(formData.get("professionalId") ?? "");
  if (!bookingId || !professionalId) return { erro: "Dados incompletos." };

  const prof = await db.professionalProfile.findFirst({ where: { id: professionalId, status: "APROVADA" }, select: { id: true } });
  if (!prof) return { erro: "Profissional inválida ou não aprovada." };

  const dados = await db.booking.findUnique({
    where: { id: bookingId },
    select: { data: true, inicioMin: true },
  });
  if (!dados) return { erro: "Agendamento não encontrado." };

  await db.$transaction([
    db.booking.update({
      where: { id: bookingId },
      data: {
        professionalId,
        // Ela não escolheu este serviço, então ganha prazo para confirmar o recebimento
        // ou recusar. Sem vínculo de trabalho, aceitar não pode ser automático.
        designadoEm: new Date(),
        recusaAte: prazoDeRecusa(dados.data, dados.inicioMin),
        recebimentoConfirmadoEm: null,
      },
    }),
    db.bookingOffer.updateMany({ where: { bookingId, status: "PENDENTE" }, data: { status: "EXPIRADA", respondidoEm: new Date() } }),
  ]);

  // Atribuir à mão passava direto para AGENDADO e não cobrava nada: a profissional via
  // o serviço confirmado no painel e ia à casa da cliente sem que existisse cobrança.
  // Quem define o status agora é a cobrança, igual ao aceite pelo painel dela.
  try {
    await criarCobrancaDoAceite(bookingId);
  } catch (err) {
    console.error("[admin] atribuição sem cobrança", err);
    await db.booking.update({ where: { id: bookingId }, data: { professionalId: null } });
    return { erro: "Não consegui gerar a cobrança deste serviço. A atribuição foi desfeita." };
  }

  // Atribuir à mão não passa pela oferta, então não havia nada que avisasse a
  // profissional: ela só veria o serviço se abrisse o painel por conta própria.
  await avisarDesignacao(bookingId);

  revalidatePath("/admin/agendamentos");
  return {
    ok: `Serviço designado e cobrança enviada à cliente. A profissional foi avisada e tem ${HORAS_PARA_RECUSAR} h para confirmar ou recusar.`,
  };
}
