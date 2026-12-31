import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { atualizarAviso } from "@/lib/avisos/registro";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { celularLocal, configurado, primeiraVez, responder } from "@/lib/whatsapp";
import { atualizarEntrega, receberMensagem } from "@/lib/whatsapp/atendimento";
import { guardarObservacao, responderBotao } from "@/lib/whatsapp/respostas";

/**
 * Mensagens recebidas no WhatsApp. PARAR e VOLTAR controlam os avisos, os botões de oferta e de
 * avaliação agem na plataforma, e todo o resto vira conversa em /admin/atendimento. O texto da
 * pessoa nunca vai para o log.
 */

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A Meta confere o endereço uma vez, ao cadastrar o webhook. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const esperado = env.WHATSAPP_VERIFY_TOKEN;
  if (!esperado || esperado.length < 16 || q.get("hub.mode") !== "subscribe" || !iguais(q.get("hub.verify_token") ?? "", esperado)) {
    return new NextResponse("não autorizado", { status: 403 });
  }
  return new NextResponse(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

/** A mensagem não chegou ao banco: só neste caso vale a Meta mandar de novo. */
class NaoGuardada extends Error {}

type Midia = { caption?: string };
type Mensagem = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  image?: Midia;
  video?: Midia;
  document?: Midia;
};

type Corpo = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Mensagem[];
        statuses?: Array<{
          id?: string;
          status?: string;
          recipient_id?: string;
          errors?: Array<{ code?: number; title?: string; error_data?: { details?: string } }>;
        }>;
      };
    }>;
  }>;
};

export async function POST(request: Request) {
  const segredo = env.WHATSAPP_APP_SECRET;
  const bruto = await request.text();
  const assinatura = request.headers.get("x-hub-signature-256") ?? "";
  if (!segredo || !iguais(assinatura, `sha256=${createHmac("sha256", segredo).update(bruto).digest("hex")}`)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  let corpo: Corpo;
  try {
    corpo = JSON.parse(bruto) as Corpo;
  } catch {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }

  let perdeu = false;
  for (const { value } of (corpo.entry ?? []).flatMap((e) => e.changes ?? [])) {
    if (value?.metadata?.phone_number_id !== env.WHATSAPP_PHONE_NUMBER_ID) continue;
    for (const s of value?.statuses ?? []) {
      const erro = s.errors?.[0];
      const falhou = s.status === "failed";
      if (falhou) console.error("[whatsapp] não entregue:", erro?.code, erro?.title, erro?.error_data?.details ?? "");
      if (!s.id || !s.status) continue;
      const falha = falhou
        ? {
            destino: s.recipient_id ? (celularLocal(s.recipient_id) ?? s.recipient_id) : null,
            codigo: erro?.code,
            motivo: erro?.error_data?.details ?? erro?.title ?? "A Meta não informou o motivo.",
          }
        : null;
      try {
        await atualizarEntrega(s.id, s.status);
        await atualizarAviso(s.id, s.status, falha);
      } catch (err) {
        console.error("[whatsapp] status não gravado", err instanceof Error ? err.message : err);
      }
    }
    for (const m of value?.messages ?? []) {
      if (!m.id || !m.from || !configurado()) continue;
      const nome = value?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name?.trim().slice(0, 80);
      const marca = `msg:${createHash("sha256").update(m.id).digest("hex")}`;
      try {
        if (!(await primeiraVez(marca, "RECEBIDA"))) continue;
        await atender({ ...m, id: m.id, from: m.from }, nome || undefined);
      } catch (err) {
        console.error("[whatsapp] mensagem não processada", err instanceof Error ? err.message : err);
        if (!(err instanceof NaoGuardada)) continue;
        perdeu = true;
        await db.webhookEvento
          .deleteMany({ where: { provider: "whatsapp", eventoId: marca } })
          .catch(() => undefined);
      }
    }
  }
  if (perdeu) return NextResponse.json({ erro: "tente de novo" }, { status: 503 });
  return NextResponse.json({ recebido: true });
}

async function atender(m: Mensagem & { id: string; from: string }, nomePerfil?: string): Promise<void> {
  // Reação a uma mensagem e troca de número não são conversa.
  if (m.type === "reaction" || m.type === "system") return;
  const de = m.from;
  const botao = m.button?.payload;
  const legenda = m.image?.caption ?? m.video?.caption ?? m.document?.caption;
  const texto = (m.type === "text" ? m.text?.body : (m.button?.text ?? legenda)) ?? "";

  const comando = texto.trim().toUpperCase().replace(/[.!]+$/, "");
  const celular = celularLocal(de);

  if (celular && botao) {
    let resposta: string | null;
    try {
      resposta = await responderBotao(celular, botao);
    } catch (err) {
      console.error("[whatsapp] botão falhou", err instanceof Error ? err.message : err);
      resposta = "Não conseguimos registrar a sua resposta. Toque no botão de novo em instantes ou use o painel.";
    }
    if (resposta) {
      revalidatePath("/profissional");
      revalidatePath("/cliente", "layout");
      await responder(de, resposta);
      return;
    }
  }

  if (celular && (comando === "PARAR" || comando === "VOLTAR")) {
    const parar = comando === "PARAR";
    await db.user.updateMany({ where: { telefone: celular }, data: { whatsappRecusadoEm: parar ? new Date() : null } });
    await responder(
      de,
      parar
        ? "Pronto, você não recebe mais avisos por aqui. Os avisos por e-mail continuam. Para voltar a receber, responda VOLTAR."
        : "Pronto, você volta a receber os avisos por aqui.",
    );
    return;
  }

  if (celular && (await guardarObservacao(celular, texto))) {
    await responder(de, "Obrigado, sua observação foi registrada junto com a avaliação.");
    return;
  }

  try {
    await receberMensagem({ waId: m.id, de, nomePerfil, tipo: botao ? "text" : (m.type ?? "text"), texto });
  } catch (err) {
    throw new NaoGuardada(err instanceof Error ? err.message : "erro no banco");
  }
}
