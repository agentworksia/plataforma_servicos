"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { atribuirProximaDaFila } from "@/lib/matching";
import { criarCobrancaDoAceite } from "@/lib/bookings/cobranca";
import { estornarPagamento } from "@/lib/bookings/estorno";
import { avisarCobrancaACliente, avisarDesignacao, avisarServicoRetirado } from "@/lib/email/notificacoes";
import { HORAS_PARA_RECUSAR, prazoDeRecusa } from "@/lib/bookings/designacao";
import { cobrancaJaValendo, estaEmDia } from "@/lib/assinaturas";
import { instanteDoServico } from "@/lib/format";
import { primeiraVez } from "@/lib/whatsapp";
import type { BookingStatus } from "@/generated/prisma/enums";

const DATA_PASSOU = "A data deste serviço já passou. Edite a data antes, ou cancele ou exclua o agendamento.";

export type AdminBookingState = { erro?: string; ok?: string } | undefined;

export async function reprocessarFila(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { erro: "Agendamento inválido." };

  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { status: true, data: true, inicioMin: true } });
  if (!b || b.status !== "AGUARDANDO_PROFISSIONAL") return { erro: "Só dá para reprocessar quem está aguardando." };
  if (instanteDoServico(b.data, b.inicioMin) <= new Date()) return { erro: DATA_PASSOU };

  const r = await atribuirProximaDaFila(bookingId);
  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/aguardando");
  return r.status === "OFERTA_ENVIADA" ? { ok: "Oferta enviada ao próximo da fila." } : { erro: "Nenhuma profissional elegível no momento." };
}

/** Repete os avisos de um serviço que ainda espera a cliente pagar. Não muda prazo nem cobrança. */
export async function reenviarAvisos(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      pagamentoExpiraEm: true,
      professionalId: true,
      recusaAte: true,
      recebimentoConfirmadoEm: true,
      payment: { select: { status: true } },
    },
  });
  const agora = new Date();
  if (
    b?.status !== "AGUARDANDO_PAGAMENTO" ||
    b.payment?.status !== "PENDENTE" ||
    !b.pagamentoExpiraEm ||
    b.pagamentoExpiraEm <= agora
  ) {
    return { erro: "Este serviço não está mais aguardando pagamento. Atualize a página." };
  }

  // Cada aviso entregue é cobrado pela Meta: um segundo clique não pode mandar tudo de novo.
  const janela = Math.floor(agora.getTime() / (10 * 60_000));
  if (!(await primeiraVez(`reenvio:${bookingId}:${janela}`, "AVISO"))) {
    return { erro: "Os avisos acabaram de ser reenviados. Espere 10 minutos para repetir." };
  }

  const profissionalPendente =
    !!b.professionalId && !b.recebimentoConfirmadoEm && !!b.recusaAte && b.recusaAte > agora;
  await Promise.all([
    avisarCobrancaACliente(bookingId, "NOVA"),
    profissionalPendente ? avisarDesignacao(bookingId) : undefined,
  ]);
  return {
    ok: profissionalPendente
      ? "Avisos reenviados à cliente (pagar) e à profissional (confirmar)."
      : "Aviso reenviado à cliente (pagar). A profissional não tem nada a confirmar agora.",
  };
}

export async function tentarEstorno(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const paymentId = String(formData.get("paymentId") ?? "");
  // Só repete o que já foi recusado: por aqui não se estorna um serviço que ainda vai acontecer.
  const p = await db.payment.findUnique({ where: { id: paymentId }, select: { status: true } });
  if (p?.status !== "REEMBOLSO_RECUSADO") return { erro: "Esta devolução não está mais recusada. Atualize a página." };

  const r = await estornarPagamento(paymentId);
  revalidatePath("/admin/aguardando");
  if (r === "REEMBOLSO_RECUSADO") return { erro: "O Asaas recusou de novo. Veja o motivo acima." };
  return { ok: r === "REEMBOLSADO" ? "Valor devolvido." : "Devolução em andamento no Asaas." };
}

export async function atribuirManualmente(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  const professionalId = String(formData.get("professionalId") ?? "");
  if (!bookingId || !professionalId) return { erro: "Dados incompletos." };

  const prof = await db.professionalProfile.findFirst({
    where: { id: professionalId, status: "APROVADA" },
    select: { id: true, assinatura: { select: { ativaAte: true } } },
  });
  if (!prof) return { erro: "Profissional inválida ou não aprovada." };
  // A mesma regra da fila automática: sem plano em dia não entra em serviço, nem pela mão
  // do admin. A tela já desabilita a opção; isto barra o pedido montado fora dela.
  if ((await cobrancaJaValendo()) && !estaEmDia(prof.assinatura)) {
    return { erro: "Essa profissional está sem plano em dia e não pode ser designada." };
  }

  const dados = await db.booking.findUnique({
    where: { id: bookingId },
    select: { data: true, inicioMin: true, status: true, professionalId: true },
  });
  if (!dados) return { erro: "Agendamento não encontrado." };

  // Designar e TROCAR usam esta mesma ação. Trocar vale enquanto a profissional atual ainda
  // não começou: serviço em andamento, concluído ou cancelado não se redesigna. A cobrança é
  // idempotente (criarCobrancaDoAceite não cobra de novo quem já pagou), então trocar não gera
  // nova cobrança para a cliente.
  const DESIGNAVEL: BookingStatus[] = ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "AGENDADO"];
  if (!DESIGNAVEL.includes(dados.status)) {
    return { erro: "Só dá para designar ou trocar enquanto o serviço aguarda ou está agendado — não um em andamento, concluído ou cancelado." };
  }
  if (instanteDoServico(dados.data, dados.inicioMin) <= new Date()) return { erro: DATA_PASSOU };
  if (dados.professionalId === professionalId) {
    return { erro: "Essa profissional já é a designada deste serviço." };
  }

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
  if (dados.professionalId) {
    await avisarServicoRetirado(bookingId, dados.professionalId, "o serviço passou para outra profissional");
  }
  await avisarDesignacao(bookingId);

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/aguardando");
  const troca = !!dados.professionalId;
  return {
    ok: troca
      ? `Profissional trocada. A nova foi avisada e tem ${HORAS_PARA_RECUSAR} h para confirmar ou recusar; a cobrança da cliente segue a mesma.`
      : `Serviço designado e cobrança enviada à cliente. A profissional foi avisada e tem ${HORAS_PARA_RECUSAR} h para confirmar ou recusar.`,
  };
}
