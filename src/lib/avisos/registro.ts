import "server-only";
import { db } from "@/lib/db";
import type { CanalAviso, StatusMensagem } from "@/generated/prisma/enums";

/** Prazo prometido na política de privacidade. */
const MESES_GUARDADOS = 6;

type Aviso = {
  bookingId?: string;
  canal: CanalAviso;
  /** Nome do modelo do WhatsApp; o e-mail equivalente usa o mesmo. */
  tipo: string;
  destino: string | null;
  status: "ENVIADA" | "FALHOU";
  /** Id da mensagem na Meta ou no Resend. Falta quando a recusa veio já no envio. */
  externoId?: string;
  codigo?: number;
  motivo?: string;
};

/** Nunca lança: o registro não pode atrapalhar o envio. */
export async function registrarAviso(a: Aviso): Promise<void> {
  try {
    const data = { ...a, motivo: a.motivo?.slice(0, 500) };
    if (!a.externoId) {
      await db.avisoEnviado.create({ data });
      return;
    }
    // O aviso de entrega da Meta pode chegar antes desta linha: aí o status dele prevalece.
    await db.avisoEnviado.upsert({
      where: { externoId: a.externoId },
      create: data,
      update: { bookingId: a.bookingId, tipo: a.tipo, destino: a.destino },
    });
  } catch (err) {
    console.error("[aviso] registro falhou", a.tipo, err instanceof Error ? err.message : err);
  }
}

/** Os avisos de entrega chegam repetidos e fora de ordem: o status só avança. */
export const AVANCO: Record<string, { novo: StatusMensagem; de: StatusMensagem[] }> = {
  delivered: { novo: "ENTREGUE", de: ["ENVIADA"] },
  read: { novo: "LIDA", de: ["ENVIADA", "ENTREGUE"] },
  failed: { novo: "FALHOU", de: ["ENVIADA"] },
};

export async function atualizarAviso(
  externoId: string,
  status: string,
  falha: { destino: string | null; codigo?: number; motivo: string } | null,
): Promise<void> {
  const passo = AVANCO[status];
  if (!passo) return;
  const { count } = await db.avisoEnviado.updateMany({
    where: { externoId, status: { in: passo.de } },
    data: { status: passo.novo, codigo: falha?.codigo, motivo: falha?.motivo },
  });
  if (count > 0 || !falha) return;
  // Resposta do atendimento tem o próprio registro, na conversa.
  if (await db.mensagemWhatsapp.count({ where: { waId: externoId } })) return;
  await db.avisoEnviado.createMany({
    data: { externoId, canal: "WHATSAPP", status: "FALHOU", ...falha },
    skipDuplicates: true,
  });
}

export function avisosQueNaoChegaram(horas: number): Promise<number> {
  return db.avisoEnviado.count({ where: { status: "FALHOU", criadoEm: { gt: new Date(Date.now() - horas * 3600_000) } } });
}

export async function apagarAvisosAntigos(): Promise<number> {
  const limite = new Date();
  limite.setUTCMonth(limite.getUTCMonth() - MESES_GUARDADOS);
  const { count } = await db.avisoEnviado.deleteMany({ where: { criadoEm: { lt: limite } } });
  return count;
}
