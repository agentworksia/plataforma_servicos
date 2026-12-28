import "server-only";
import { db } from "@/lib/db";
import { ATENDIMENTO } from "@/lib/marca";
import { avisarMensagemRecebida } from "@/lib/email/notificacoes";
import type { StatusMensagem } from "@/generated/prisma/enums";
import { celularLocal, primeiraVez, responder } from "./index";

/** A Meta só aceita texto livre até 24 h depois da última mensagem da pessoa. */
const JANELA_MS = 24 * 3600_000;
const MESES_GUARDADOS = 12;

export const AUTOMATICA = "Resposta automática";

export function janelaAberta(ultimaRecebidaEm: Date, agora = Date.now()): boolean {
  return agora - ultimaRecebidaEm.getTime() < JANELA_MS;
}

const NOME_DO_TIPO: Record<string, string> = {
  audio: "um áudio",
  image: "uma foto",
  video: "um vídeo",
  document: "um documento",
  sticker: "uma figurinha",
  location: "uma localização",
  contacts: "um contato",
};

export type Recebida = { waId: string; de: string; nomePerfil?: string; tipo: string; texto: string };

/** Guarda a mensagem para a equipe e confirma o recebimento a quem escreveu. */
export async function receberMensagem(m: Recebida): Promise<void> {
  const midia = m.tipo === "text" ? null : (NOME_DO_TIPO[m.tipo] ?? "um arquivo");
  const texto = midia ? `[Enviou ${midia}. O painel ainda não abre arquivos.]${m.texto ? `\n${m.texto}` : ""}` : m.texto;
  const telefone = celularLocal(m.de) ?? m.de;
  const agora = new Date();

  const conversa = await db.conversaWhatsapp.upsert({
    where: { telefone },
    create: {
      telefone,
      waId: m.de,
      nomePerfil: m.nomePerfil,
      naoLidas: 1,
      ultimaRecebidaEm: agora,
      ultimaMensagemEm: agora,
      mensagens: { create: { waId: m.waId, texto } },
    },
    update: {
      waId: m.de,
      ...(m.nomePerfil ? { nomePerfil: m.nomePerfil } : {}),
      naoLidas: { increment: 1 },
      ultimaRecebidaEm: agora,
      ultimaMensagemEm: agora,
      mensagens: { create: { waId: m.waId, texto } },
    },
    select: { id: true, naoLidas: true, nomePerfil: true },
  });

  // Daqui em diante a mensagem já está guardada: falha no aviso ou na confirmação só vai para o log.
  try {
    if (conversa.naoLidas === 1) await avisarMensagemRecebida(conversa.id, telefone, conversa.nomePerfil);

    if (midia) {
      await enviarNaConversa(
        conversa.id, m.de, `Recebemos ${midia}, mas ainda não conseguimos abrir por aqui. Pode escrever em texto, por favor?`, AUTOMATICA,
      );
      return;
    }
    // Cada resposta é cobrada, e no meio de uma conversa a confirmação só atrapalha.
    const conversando = await db.mensagemWhatsapp.count({
      where: { conversaId: conversa.id, autor: { not: null }, criadoEm: { gt: new Date(agora.getTime() - JANELA_MS) } },
    });
    if (conversando === 0 && (await primeiraVez(`confirmacao:${m.waId}`, "RESPOSTA"))) {
      await enviarNaConversa(
        conversa.id,
        m.de,
        `Olá! Recebemos sua mensagem e nossa equipe vai responder por aqui. O atendimento é ${ATENDIMENTO.horario}.`,
        AUTOMATICA,
      );
    }
  } catch (err) {
    console.error("[whatsapp] confirmação do atendimento falhou", err instanceof Error ? err.message : err);
  }
}

export async function enviarNaConversa(conversaId: string, para: string, texto: string, autor: string): Promise<void> {
  const waId = await responder(para, texto);
  await db.conversaWhatsapp.update({
    where: { id: conversaId },
    data: { ultimaMensagemEm: new Date(), mensagens: { create: { waId, texto, autor, status: "ENVIADA" } } },
  });
}

/** Os avisos de entrega chegam fora de ordem: o status só avança. */
const ANTES: Record<string, { novo: StatusMensagem; de: StatusMensagem[] }> = {
  delivered: { novo: "ENTREGUE", de: ["ENVIADA"] },
  read: { novo: "LIDA", de: ["ENVIADA", "ENTREGUE"] },
  failed: { novo: "FALHOU", de: ["ENVIADA"] },
};

export async function atualizarEntrega(waId: string, status: string): Promise<void> {
  const passo = ANTES[status];
  if (!passo) return;
  await db.mensagemWhatsapp.updateMany({ where: { waId, status: { in: passo.de } }, data: { status: passo.novo } });
}

/** O prazo é o prometido na política de privacidade. Chamado pelo cron. */
export async function apagarConversasAntigas(): Promise<number> {
  const limite = new Date();
  limite.setUTCMonth(limite.getUTCMonth() - MESES_GUARDADOS);
  const { count } = await db.mensagemWhatsapp.deleteMany({ where: { criadoEm: { lt: limite } } });
  await db.conversaWhatsapp.deleteMany({ where: { ultimaMensagemEm: { lt: limite } } });
  return count;
}
