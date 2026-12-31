"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { payments } from "@/lib/payments";
import { avisarRepasse } from "@/lib/email/notificacoes";

export type PayoutState = { erro?: string; ok?: string } | undefined;

/**
 * Antes desta data a cobrança do serviço saía com split, e o Asaas creditava a
 * profissional no ato do pagamento da cliente. Liberar um repasse desses aqui
 * transferiria o valor uma segunda vez — o dinheiro dela já saiu da plataforma.
 * Essas cobranças se resolvem na mão; o modelo de retenção só vale para as novas.
 * A data é o commit que tirou o split (7d6ad90), em UTC — o banco grava em UTC.
 */
const INICIO_DA_RETENCAO = new Date("2026-11-30T13:59:00.000Z");

type Liberacao = { ok: boolean; motivo?: string };

async function liberarUm(payoutId: string): Promise<Liberacao> {
  const p = await db.payout.findUnique({
    where: { id: payoutId },
    select: {
      id: true,
      status: true,
      valor: true,
      professionalId: true,
      bookingId: true,
      professional: { select: { repassePixChave: true, repassePixTipo: true } },
      booking: { select: { payment: { select: { status: true, criadoEm: true } } } },
    },
  });
  if (!p || p.status !== "PENDENTE") return { ok: false };

  // Sem esta checagem a plataforma pagava do próprio bolso: "liberar elegíveis" olhava
  // só se o serviço estava concluído, e um serviço podia chegar a concluído sem cobrança.
  const pagamento = p.booking.payment;
  if (!pagamento || (pagamento.status !== "PAGO_RETIDO" && pagamento.status !== "LIBERADO")) {
    return { ok: false, motivo: "a cliente não pagou este serviço" };
  }

  if (pagamento.criadoEm < INICIO_DA_RETENCAO) {
    return {
      ok: false,
      motivo:
        "esta cobrança é anterior à retenção e saiu com split — a profissional já foi creditada pelo Asaas quando a cliente pagou. Dê baixa manualmente, sem transferir de novo",
    };
  }

  // O repasse só sai por Pix na chave pessoal dela. Sem chave não há para onde mandar, e
  // tentar transferir devolveria um erro cru do provedor.
  const { repassePixChave, repassePixTipo } = p.professional;
  if (!repassePixChave || !repassePixTipo) {
    return { ok: false, motivo: "esta profissional não tem chave Pix cadastrada — peça a chave antes de liberar" };
  }

  // Daqui sai dinheiro de verdade, e o provedor recusa por motivos que o admin precisa
  // ler: chave Pix errada, saldo insuficiente, conta bloqueada. Sem este catch o erro
  // subia como falha de server action e a tela não dizia nada.
  let resultado;
  try {
    resultado = await payments.liberarRepasse({
      payoutId: p.id,
      professionalId: p.professionalId,
      valorCentavos: p.valor,
      chavePix: repassePixChave,
      tipoChavePix: repassePixTipo,
    });
  } catch (err) {
    console.error("[repasse] provedor recusou", p.id, err);
    return { ok: false, motivo: err instanceof Error ? err.message : "o provedor recusou a transferência" };
  }

  const agora = new Date();
  await db.$transaction([
    db.payout.update({
      where: { id: p.id },
      data: {
        status: resultado.status === "PAGO" ? "PAGO" : "LIBERADO",
        provider: resultado.provider,
        providerId: resultado.providerId,
        liberadoEm: agora,
        pagoEm: resultado.status === "PAGO" ? agora : null,
      },
    }),
    db.payment.updateMany({ where: { bookingId: p.bookingId }, data: { status: "LIBERADO" } }),
  ]);
  if (resultado.status === "PAGO") await avisarRepasse(p.id);
  return { ok: true };
}

export async function liberarRepasse(_prev: PayoutState, formData: FormData): Promise<PayoutState> {
  await requireRole("ADMIN");
  const payoutId = String(formData.get("payoutId") ?? "");
  if (!payoutId) return { erro: "Repasse inválido." };
  const r = await liberarUm(payoutId);
  revalidatePath("/admin/repasses");
  if (r.ok) return { ok: "Repasse liberado." };
  return {
    erro: `Repasse não liberado: ${r.motivo ?? "ele não está mais pendente"}.`,
  };
}

export async function liberarElegiveis(_prev: PayoutState, _formData: FormData): Promise<PayoutState> {
  await requireRole("ADMIN");
  const elegiveis = await db.payout.findMany({
    where: { status: "PENDENTE", liberadoEm: { lte: new Date() }, booking: { status: "CONCLUIDO" } },
    select: { id: true },
  });
  let n = 0;
  let barrados = 0;
  for (const p of elegiveis) {
    const r = await liberarUm(p.id);
    if (r.ok) n++;
    else if (r.motivo) barrados++;
  }
  revalidatePath("/admin/repasses");
  return {
    ok:
      barrados > 0
        ? `${n} repasse(s) liberado(s). ${barrados} ficaram de fora — abra um a um para ver o motivo.`
        : `${n} repasse(s) liberado(s).`,
  };
}

/**
 * Dá baixa num repasse sem mover dinheiro.
 *
 * Existe para o caso em que a profissional já recebeu por fora do fluxo atual: as
 * cobranças anteriores a `INICIO_DA_RETENCAO`, que saíram com split e creditaram a
 * profissional no ato do pagamento, e qualquer Pix que o admin faça na mão. Sem isto
 * o repasse ficaria pendente para sempre, convidando um segundo pagamento.
 */
export async function darBaixaManual(_prev: PayoutState, formData: FormData): Promise<PayoutState> {
  const admin = await requireRole("ADMIN");
  const payoutId = String(formData.get("payoutId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim();
  if (!payoutId) return { erro: "Repasse inválido." };

  const p = await db.payout.findUnique({
    where: { id: payoutId },
    select: { id: true, status: true, bookingId: true },
  });
  if (!p) return { erro: "Repasse não encontrado." };
  if (p.status === "PAGO") return { erro: "Este repasse já está pago." };

  const agora = new Date();
  await db.$transaction([
    db.payout.update({
      where: { id: p.id },
      data: {
        status: "PAGO",
        provider: "manual",
        pagoEm: agora,
        observacao: `Baixa manual por ${admin.email ?? admin.id} em ${agora.toISOString()}${motivo ? ` — ${motivo}` : ""}`,
      },
    }),
    db.payment.updateMany({ where: { bookingId: p.bookingId }, data: { status: "LIBERADO" } }),
  ]);

  revalidatePath("/admin/repasses");
  return { ok: "Repasse baixado sem transferência." };
}
