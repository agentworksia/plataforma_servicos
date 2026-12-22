import "server-only";
import { db } from "@/lib/db";
import { payments } from "@/lib/payments";
import { avisarAdminsDoBooking } from "@/lib/email/notificacoes";

export type ResultadoEstorno = "REEMBOLSADO" | "REEMBOLSO_PROCESSANDO" | "REEMBOLSO_RECUSADO";

const UMA_HORA = 3_600_000;
/** Depois disso a causa não é passageira: para de insistir e fica só o botão do admin. */
const MAX_TENTATIVAS = 72;

/**
 * Devolve o valor de um pagamento retido e grava o que **de fato** aconteceu.
 *
 * Antes o pagamento virava `REEMBOLSADO` mesmo com o Asaas recusando: a cliente lia
 * "reembolsado" sem ter recebido, e ninguém ficava sabendo. A causa de recusa que o Asaas
 * documenta é saldo insuficiente na conta, que se resolve sozinha quando entra dinheiro —
 * por isso a recusa é tentada de novo pelo cron.
 *
 * O `updateMany` é a trava: dois cliques, ou um clique junto com o cron, não pedem dois estornos.
 */
export async function estornarPagamento(paymentId: string): Promise<ResultadoEstorno | null> {
  const reservado = await db.payment.updateMany({
    where: { id: paymentId, status: { in: ["PAGO_RETIDO", "REEMBOLSO_RECUSADO"] } },
    data: {
      status: "REEMBOLSO_PROCESSANDO",
      reembolsoTentadoEm: new Date(),
      reembolsoTentativas: { increment: 1 },
      reembolsoMotivo: null,
    },
  });
  if (reservado.count === 0) return null;

  const p = await db.payment.findUniqueOrThrow({
    where: { id: paymentId },
    select: { id: true, bookingId: true, providerId: true, valor: true, reembolsoTentativas: true },
  });

  let resultado: ResultadoEstorno;
  let motivo: string | null = null;
  try {
    if (!p.providerId) throw new Error("A cobrança não tem identificador no provedor.");
    // Numa nova tentativa, a anterior pode ter passado e só a resposta ter se perdido.
    const atual = p.reembolsoTentativas > 1 ? await payments.consultarStatus(p.providerId) : null;
    if (atual === "REEMBOLSADO" || atual === "REEMBOLSO_PROCESSANDO") resultado = atual;
    else resultado = await payments.reembolsar(p.providerId);
  } catch (err) {
    console.error("[estorno] recusado", p.bookingId, err);
    resultado = "REEMBOLSO_RECUSADO";
    motivo = motivoLegivel(err);
  }

  await gravar(p, resultado, motivo);
  // Só na primeira recusa: a cada hora viraria ruído.
  if (resultado === "REEMBOLSO_RECUSADO" && p.reembolsoTentativas === 1) await avisarRecusa(p.bookingId, motivo);
  return resultado;
}

/** Recusa que chega depois, pelo webhook ou pela conferência do cron. */
export async function registrarEstornoNegado(providerId: string, motivo: string): Promise<void> {
  const p = await db.payment.findUnique({ where: { providerId }, select: { id: true, bookingId: true, valor: true } });
  if (!p) return;
  const mudou = await db.payment.updateMany({
    where: { id: p.id, status: "REEMBOLSO_PROCESSANDO" },
    data: { status: "REEMBOLSO_RECUSADO", reembolsoMotivo: motivo },
  });
  if (mudou.count > 0) await avisarRecusa(p.bookingId, motivo);
}

/** Refaz as devoluções recusadas e confere as que estavam em processamento. Roda no cron. */
export async function retomarEstornos(): Promise<{ devolvidos: number; recusados: number }> {
  const parados = await db.payment.findMany({
    where: {
      status: { in: ["REEMBOLSO_RECUSADO", "REEMBOLSO_PROCESSANDO"] },
      reembolsoTentadoEm: { lt: new Date(Date.now() - UMA_HORA) },
      reembolsoTentativas: { lt: MAX_TENTATIVAS },
    },
    select: { id: true, status: true, providerId: true, valor: true },
    take: 50,
  });

  let devolvidos = 0;
  let recusados = 0;
  for (const p of parados) {
    try {
      if (p.status === "REEMBOLSO_RECUSADO") {
        const r = await estornarPagamento(p.id);
        if (r === "REEMBOLSADO") devolvidos++;
        if (r === "REEMBOLSO_RECUSADO") recusados++;
        continue;
      }
      if (!p.providerId) continue;
      const atual = await payments.consultarStatus(p.providerId);
      if (atual === "REEMBOLSADO") {
        await gravar(p, "REEMBOLSADO", null);
        devolvidos++;
      } else if (atual === "PAGO_RETIDO") {
        await registrarEstornoNegado(p.providerId, "O Asaas não concluiu a devolução.");
        recusados++;
      } else {
        await db.payment.update({ where: { id: p.id }, data: { reembolsoTentadoEm: new Date() } });
      }
    } catch (err) {
      console.error("[estorno] não consegui conferir", p.id, err);
    }
  }
  return { devolvidos, recusados };
}

async function gravar(p: { id: string; valor: number }, status: ResultadoEstorno, motivo: string | null) {
  // O webhook pode ter confirmado antes desta linha; não rebaixa o que já foi devolvido.
  await db.payment.updateMany({
    where: { id: p.id, status: "REEMBOLSO_PROCESSANDO" },
    data: {
      status,
      reembolsoMotivo: motivo,
      ...(status === "REEMBOLSADO" ? { reembolsadoEm: new Date(), valorReembolsado: p.valor } : {}),
    },
  });
}

async function avisarRecusa(bookingId: string, motivo: string | null) {
  await avisarAdminsDoBooking(bookingId, "ESTORNO_RECUSADO", motivo ?? undefined);
}

/** "Asaas 400 em /payments/x/refund: Saldo insuficiente" → só a parte que o admin usa. */
function motivoLegivel(err: unknown): string {
  const texto = err instanceof Error ? err.message : String(err);
  return texto.replace(/^Asaas \d+ em \S+: /, "").slice(0, 300) || "O provedor recusou sem informar o motivo.";
}
