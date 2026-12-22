"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { avisarAdminsDoBooking } from "@/lib/email/notificacoes";
import { cancelarComPolitica } from "@/lib/bookings/cancelamento";
import { avisarCancelamento, situacaoDoValor } from "@/lib/whatsapp/avisos";

export type BookingClienteState = { erro?: string } | undefined;

async function clienteId(): Promise<string> {
  const user = await requireRole("CLIENTE");
  const c = await db.clientProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!c) throw new Error("Perfil de cliente não encontrado.");
  return c.id;
}

export async function cancelarAgendamento(_prev: BookingClienteState, formData: FormData): Promise<BookingClienteState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300) || null;
  if (!bookingId) return { erro: "Agendamento inválido." };
  const clientId = await clienteId();

  const b = await db.booking.findFirst({
    where: { id: bookingId, clientId },
    select: { id: true, status: true, data: true, inicioMin: true, payment: { select: { id: true, status: true, providerId: true, valor: true } } },
  });
  if (!b) return { erro: "Agendamento não encontrado." };
  if (b.status !== "AGUARDANDO_PROFISSIONAL" && b.status !== "AGENDADO") {
    return { erro: "Este agendamento não pode mais ser cancelado por aqui." };
  }

  const prazoHoras = await getSettingNumber("PRAZO_CANCELAMENTO_SEM_CUSTO_HORAS", 24);
  const { semCusto, estorno } = await cancelarComPolitica(b, {
    prazoHoras,
    canceladoPor: "CLIENTE",
    motivo: motivo ?? undefined,
  });

  await avisarAdminsDoBooking(
    bookingId,
    "CANCELADO",
    !semCusto
      ? "Cancelado pela cliente fora do prazo — <strong>não</strong> houve estorno."
      : estorno === "REEMBOLSADO"
        ? "Cancelado pela cliente dentro do prazo — o valor foi estornado."
        : estorno === "REEMBOLSO_PROCESSANDO"
          ? "Cancelado pela cliente dentro do prazo — a devolução está em processamento no Asaas."
          : estorno === "REEMBOLSO_RECUSADO"
            ? "Cancelado pela cliente dentro do prazo — <strong>o Asaas recusou a devolução</strong>. O site vai tentar de novo de hora em hora."
            : "Cancelado pela cliente dentro do prazo — não havia pagamento a devolver.",
  );

  await avisarCancelamento(bookingId, situacaoDoValor(b.payment?.status === "PAGO_RETIDO", estorno));

  revalidatePath(`/cliente/agendamentos/${bookingId}`);
  revalidatePath("/cliente");
  return undefined;
}

const avaliacaoSchema = z.object({
  bookingId: z.string().min(1),
  nota: z.coerce.number().int().min(1).max(5),
  comentario: z.string().trim().max(500).optional(),
});

export async function avaliarServico(_prev: BookingClienteState, formData: FormData): Promise<BookingClienteState> {
  const parsed = avaliacaoSchema.safeParse({
    bookingId: formData.get("bookingId"),
    nota: formData.get("nota"),
    comentario: formData.get("comentario") || undefined,
  });
  if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const clientId = await clienteId();

  const b = await db.booking.findFirst({
    where: { id: parsed.data.bookingId, clientId },
    select: { status: true, professionalId: true, review: { select: { id: true } } },
  });
  if (!b || b.status !== "CONCLUIDO" || !b.professionalId) return { erro: "Só é possível avaliar um serviço concluído." };
  if (b.review) return { erro: "Este serviço já foi avaliado." };

  await db.review.create({
    data: {
      bookingId: parsed.data.bookingId,
      professionalId: b.professionalId,
      clientId,
      nota: parsed.data.nota,
      comentario: parsed.data.comentario ?? null,
    },
  });
  revalidatePath(`/cliente/agendamentos/${parsed.data.bookingId}`);
  return undefined;
}
