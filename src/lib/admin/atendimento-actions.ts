"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { envioLigado } from "@/lib/whatsapp";
import { enviarNaConversa, janelaAberta } from "@/lib/whatsapp/atendimento";

export type EstadoResposta = { erro?: string; enviada?: number } | undefined;

export async function responderConversa(_prev: EstadoResposta, formData: FormData): Promise<EstadoResposta> {
  const admin = await requireRole("ADMIN");
  const conversaId = String(formData.get("conversaId") ?? "");
  const texto = String(formData.get("texto") ?? "").trim();
  if (!texto) return { erro: "Escreva a mensagem." };
  if (texto.length > 4000) return { erro: "A mensagem passa de 4.000 caracteres. Divida em duas." };
  if (!(await envioLigado())) return { erro: "O envio pelo painel está desligado. Atualize a página e responda pelo seu WhatsApp." };

  const c = await db.conversaWhatsapp.findUnique({
    where: { id: conversaId },
    select: { waId: true, ultimaRecebidaEm: true },
  });
  if (!c) return { erro: "Conversa não encontrada." };
  if (!janelaAberta(c.ultimaRecebidaEm)) {
    return { erro: "Passaram 24 horas da última mensagem desta pessoa. O WhatsApp só deixa responder quando ela escrever de novo." };
  }

  try {
    await enviarNaConversa(conversaId, c.waId, texto, admin.email ?? "Equipe");
  } catch (err) {
    console.error("[whatsapp] resposta da equipe falhou", err instanceof Error ? err.message : err);
    return { erro: "O WhatsApp não aceitou a mensagem. Confira a conversa antes de tentar de novo." };
  }
  revalidatePath("/admin/atendimento");
  return { enviada: Date.now() };
}

export async function marcarComoLida(conversaId: string): Promise<void> {
  await requireRole("ADMIN");
  await db.conversaWhatsapp.updateMany({ where: { id: String(conversaId) }, data: { naoLidas: 0 } });
  revalidatePath("/admin", "layout");
}
