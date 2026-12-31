import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { payments } from "@/lib/payments";
import { criarCobrancaDoAceite, lembrarPagamentosVencendo, liberarAceitesNaoPagos } from "@/lib/bookings/cobranca";
import { retomarEstornos } from "@/lib/bookings/estorno";
import { passarOfertasVencidas } from "@/lib/matching/serie";
import { renovarFaturas, sincronizarStatusDasAssinaturas } from "@/lib/assinaturas";
import { getSetting } from "@/lib/settings";
import { comTrava } from "@/lib/trava";
import { conferirLiberacao, preparar } from "@/lib/whatsapp";
import { apagarConversasAntigas } from "@/lib/whatsapp/atendimento";
import { apagarAvisosAntigos } from "@/lib/avisos/registro";
import { avisarRepasse } from "@/lib/email/notificacoes";
import { lembrarVespera } from "@/lib/whatsapp/avisos";

export const maxDuration = 60;

/** Quantas horas antes da data a ocorrência de uma série é cobrada. */
const ANTECEDENCIA_HORAS = 48;

function iguais(x: string, y: string): boolean {
  const a = Buffer.from(x);
  const b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Duas origens: a Vercel, com CRON_SECRET, e o agendador do banco (prisma/cron-supabase.sql),
 * cujo token nasce e fica no cofre do Supabase. Aqui só existe o SHA-256 dele.
 */
async function autorizado(request: Request): Promise<boolean> {
  const recebido = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (recebido.length < 16) return false;
  const daVercel = env.CRON_SECRET;
  if (daVercel && daVercel.length >= 16 && iguais(recebido, daVercel)) return true;
  const hash = await getSetting("CRON_TOKEN_SHA256", "");
  return hash.length === 64 && iguais(createHash("sha256").update(recebido).digest("hex"), hash);
}

/**
 * Rotina periódica. Faz o que não pode depender de alguém estar com o site aberto:
 *   1. passa para a próxima as ofertas sem resposta no prazo;
 *   2. lembra a cliente de que o prazo para pagar está acabando;
 *   3. devolve à fila os aceites que a cliente não pagou no prazo;
 *   4. cobra a próxima ocorrência das séries, perto da data;
 *   5. confirma os repasses que o banco ainda estava processando;
 *   6. refaz as devoluções recusadas e confere as que estão em andamento;
 *   7. põe o status das assinaturas de acordo com o período pago;
 *   8. traz a fatura do próximo mês da mensalidade e avisa a profissional;
 *   9. lembra a cliente do serviço de amanhã e prepara a conta do WhatsApp até ela ficar pronta.
 *
 * Roda a cada 5 minutos pelo agendador do Supabase; a chamada diária da Vercel (vercel.json)
 * é reserva. Sem credencial válida recusa tudo, senão qualquer pessoa dispara cobrança e
 * refila serviço alheio.
 */
export async function GET(request: Request) {
  if (!(await autorizado(request))) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  const resultado = await comTrava("CRON_TRAVA", 2 * 60_000, rodar);
  return NextResponse.json(resultado ?? { emAndamento: true });
}

/** Uma etapa que falha não pode impedir as outras de rodar. */
async function etapa<T>(nome: string, fn: () => Promise<T>): Promise<T | "falhou"> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[cron] etapa ${nome} falhou`, err);
    return "falhou";
  }
}

async function rodar() {
  return {
    ofertas: await etapa("ofertas", passarOfertasVencidas),
    lembretes: await etapa("lembretes", lembrarPagamentosVencendo),
    liberados: await etapa("liberados", liberarAceitesNaoPagos),
    cobradas: await etapa("cobradas", cobrarSeries),
    repasses: await etapa("repasses", confirmarRepassesEmTransito),
    estornos: await etapa("estornos", retomarEstornos),
    assinaturas: await etapa("assinaturas", sincronizarStatusDasAssinaturas),
    renovacoes: await etapa("renovacoes", () => renovarFaturas()),
    vesperas: await etapa("vesperas", lembrarVespera),
    conversasApagadas: await etapa("conversasApagadas", apagarConversasAntigas),
    avisosApagados: await etapa("avisosApagados", apagarAvisosAntigos),
    whatsapp: await etapa("whatsapp", preparar),
    whatsappLiberacao: await etapa("whatsappLiberacao", conferirLiberacao),
  };
}

async function cobrarSeries(): Promise<number> {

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

  return cobradas;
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
        await avisarRepasse(p.id);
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
