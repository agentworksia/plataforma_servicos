"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { avisarAdminsDoBooking, avisarServicoRetirado } from "@/lib/email/notificacoes";
import { payments } from "@/lib/payments";
import { confirmarPagamentoDeServico } from "@/lib/bookings/cobranca";
import { cancelarComPolitica, HORAS_MINIMAS_PARA_CANCELAR, situacaoDoCancelamento } from "@/lib/bookings/cancelamento";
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
    select: { id: true, status: true, data: true, inicioMin: true, professionalId: true, payment: { select: { id: true, status: true, providerId: true, valor: true } } },
  });
  if (!b) return { erro: "Agendamento não encontrado." };
  if (!["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "AGENDADO"].includes(b.status)) {
    return { erro: "Este agendamento não pode mais ser cancelado por aqui." };
  }

  const prazoHoras = await getSettingNumber("PRAZO_CANCELAMENTO_SEM_CUSTO_HORAS", 24);
  if (!situacaoDoCancelamento(b.data, b.inicioMin, prazoHoras).aberto) {
    return { erro: `O cancelamento por aqui vai até ${HORAS_MINIMAS_PARA_CANCELAR} horas antes do serviço. Fale com a equipe.` };
  }

  // Cobrança em aberto sai do Asaas antes: cancelar só aqui deixaria a cliente pagar por um
  // serviço que não existe mais.
  const cobranca = b.payment;
  const emAberto = cobranca?.status === "PENDENTE" || cobranca?.status === "FALHOU";
  if (cobranca?.providerId && emAberto) {
    try {
      const situacao = await payments.consultarStatus(cobranca.providerId);
      if (situacao === "PAGO_RETIDO") {
        await confirmarPagamentoDeServico(cobranca.providerId);
        revalidatePath(`/cliente/agendamentos/${bookingId}`);
        return { erro: "O seu pagamento acabou de ser confirmado. Confira as condições e cancele de novo, se ainda quiser." };
      }
      if (situacao !== "REMOVIDA") await payments.cancelarCobranca(cobranca.providerId);
    } catch (err) {
      console.error("[cancelamento] não consegui cancelar a cobrança", bookingId, err);
      return { erro: "Não consegui cancelar a cobrança agora. Tente de novo em instantes." };
    }
    await db.payment.deleteMany({ where: { id: cobranca.id, status: { in: ["PENDENTE", "FALHOU"] } } });
  }
  const semPagamento = !cobranca || emAberto;

  const { semCusto, estorno } = await cancelarComPolitica(b, {
    prazoHoras,
    canceladoPor: "CLIENTE",
    motivo: motivo ?? undefined,
  });

  await avisarAdminsDoBooking(
    bookingId,
    "CANCELADO",
    semPagamento
      ? "Cancelado pela cliente — não havia pagamento a devolver."
      : !semCusto
        ? "Cancelado pela cliente fora do prazo — <strong>não</strong> houve estorno."
        : estorno === "REEMBOLSADO"
          ? "Cancelado pela cliente dentro do prazo — o valor foi estornado."
          : estorno === "REEMBOLSO_PROCESSANDO"
            ? "Cancelado pela cliente dentro do prazo — a devolução está em processamento no Asaas."
            : estorno === "REEMBOLSO_RECUSADO"
              ? "Cancelado pela cliente dentro do prazo — <strong>o Asaas recusou a devolução</strong>. O site vai tentar de novo de hora em hora."
              : "Cancelado pela cliente dentro do prazo — não havia pagamento a devolver.",
  );

  if (b.professionalId) await avisarServicoRetirado(bookingId, b.professionalId, "a cliente cancelou o serviço");
  await avisarCancelamento(bookingId, situacaoDoValor(b.payment?.status === "PAGO_RETIDO", estorno));

  revalidatePath(`/cliente/agendamentos/${bookingId}`);
  revalidatePath("/cliente");
  return undefined;
}

/** A cliente escolhe Pix ou cartão ao agendar, mas só paga depois do aceite: pode mudar de ideia. */
export async function trocarFormaDePagamento(_prev: BookingClienteState, formData: FormData): Promise<BookingClienteState> {
  const parsed = z
    .object({ bookingId: z.string().min(1), metodo: z.enum(["PIX", "CARTAO"]) })
    .safeParse({ bookingId: formData.get("bookingId"), metodo: formData.get("metodo") });
  if (!parsed.success) return { erro: "Escolha uma forma de pagamento." };
  const { bookingId, metodo } = parsed.data;
  const clientId = await clienteId();

  const b = await db.booking.findFirst({
    where: { id: bookingId, clientId, status: "AGUARDANDO_PAGAMENTO" },
    select: { pagamentoExpiraEm: true, payment: { select: { id: true, status: true, providerId: true, valor: true } } },
  });
  const p = b?.payment;
  if (!b?.pagamentoExpiraEm || b.pagamentoExpiraEm < new Date() || !p?.providerId || !["PENDENTE", "FALHOU"].includes(p.status)) {
    return { erro: "Esta cobrança não está mais em aberto." };
  }

  try {
    const forma = await payments.trocarMetodo({
      providerId: p.providerId,
      metodo,
      valorCentavos: p.valor,
      vencimento: b.pagamentoExpiraEm,
    });
    await db.$transaction([
      db.payment.updateMany({
        where: { id: p.id },
        data: { metodo, checkoutUrl: forma.checkoutUrl ?? null, pixCopiaCola: forma.pixCopiaCola ?? null },
      }),
      db.booking.update({ where: { id: bookingId }, data: { metodoPagamento: metodo } }),
    ]);
  } catch (err) {
    console.error("[cobranca] troca da forma de pagamento falhou", bookingId, err);
    return { erro: "Não consegui trocar a forma de pagamento agora. Se você acabou de pagar, aguarde a confirmação." };
  }

  revalidatePath(`/cliente/agendamentos/${bookingId}`);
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
