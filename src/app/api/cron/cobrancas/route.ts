import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { payments } from "@/lib/payments";
import { criarCobrancaDoAceite, liberarAceitesNaoPagos } from "@/lib/bookings/cobranca";
import { sincronizarStatusDasAssinaturas } from "@/lib/assinaturas";

/** Quantas horas antes da data a ocorrência de uma série é cobrada. */
const ANTECEDENCIA_HORAS = 48;

function autorizado(request: Request): boolean {
  const esperado = env.CRON_SECRET;
  if (!esperado || esperado.length < 16) return false;
  const recebido = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Rotina periódica de cobrança. Faz quatro coisas que não podem depender de alguém
 * estar com o site aberto:
 *   1. devolve à fila os aceites que a cliente não pagou no prazo;
 *   2. cobra a próxima ocorrência das séries, perto da data;
 *   3. confirma os repasses que o banco ainda estava processando;
 *   4. põe o status das assinaturas de acordo com o período pago.
 *
 * Agendada em vercel.json. Protegida por CRON_SECRET: sem ele a rota recusa tudo,
 * senão qualquer pessoa dispara cobrança e refila serviço alheio.
 */
export async function GET(request: Request) {
  if (!autorizado(request)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  const liberados = await liberarAceitesNaoPagos();

  const limite = new Date(Date.now() + ANTECEDENCIA_HORAS * 3600_000);
  // Ocorrência de série já tem profissional reservada, mas fica em AGUARDANDO_PAGAMENTO
  // até ser cobrada — `AGENDADO` só depois que a cliente paga.
  const aCobrar = await db.booking.findMany({
    where: {
      status: "AGUARDANDO_PAGAMENTO",
      seriesId: { not: null },
      professionalId: { not: null },
      payment: { is: null },
      data: { lte: limite, gte: new Date() },
    },
    select: { id: true },
    take: 200,
  });

  let cobradas = 0;
  for (const b of aCobrar) {
    try {
      await criarCobrancaDoAceite(b.id);
      cobradas++;
    } catch (err) {
      console.error("[cron:cobrancas] falhou em", b.id, err);
    }
  }

  const repasses = await confirmarRepassesEmTransito();
  const assinaturas = await sincronizarStatusDasAssinaturas();

  return NextResponse.json({ liberados, cobradas, repasses, assinaturas });
}

/**
 * Repasse por Pix pode voltar "em processamento" e liquidar minutos depois. Sem esta
 * varredura ele ficaria eternamente como liberado na tela de ganhos, e a profissional
 * veria dinheiro que já está na conta dela marcado como não recebido.
 */
async function confirmarRepassesEmTransito(): Promise<number> {
  const emTransito = await db.payout.findMany({
    where: { status: "LIBERADO", providerId: { not: null } },
    select: { id: true, providerId: true },
    take: 100,
  });

  let confirmados = 0;
  for (const p of emTransito) {
    if (!p.providerId) continue;
    try {
      const status = await payments.consultarRepasse(p.providerId);
      if (status === "PAGO") {
        await db.payout.update({ where: { id: p.id }, data: { status: "PAGO", pagoEm: new Date() } });
        confirmados++;
      } else if (status === "FALHOU") {
        // Volta a pendente: o dinheiro não saiu, então o repasse ainda é devido.
        await db.payout.update({
          where: { id: p.id },
          data: { status: "PENDENTE", provider: null, providerId: null, pagoEm: null },
        });
      }
    } catch (err) {
      console.error("[cron:cobrancas] não consegui conferir o repasse", p.id, err);
    }
  }
  return confirmados;
}
