import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { MARCA } from "@/lib/marca";
import { celularLocal, configurado, primeiraVez, responder } from "@/lib/whatsapp";
import { guardarObservacao, responderBotao } from "@/lib/whatsapp/respostas";

/**
 * Mensagens recebidas no WhatsApp automático. Ninguém lê este número: quem escreve recebe uma
 * resposta por dia dizendo onde falar com a equipe. PARAR e VOLTAR controlam os avisos.
 * Os botões de oferta e de avaliação agem na plataforma. Fora a observação da avaliação, o texto
 * da pessoa não é guardado nem vai para o log.
 */

const RESPOSTA = `Olá! Este é o canal automático de avisos da ${MARCA.nome}, e as mensagens enviadas aqui não são lidas pela equipe.

Para falar com a administração, escreva para ${MARCA.contato.email}.
Para ver seus agendamentos e pagamentos, acesse ${env.NEXT_PUBLIC_APP_URL?.replace(/^https?:\/\//, "")}.

Para não receber mais avisos por aqui, responda PARAR.`;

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

type Corpo = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string }; button?: { payload?: string } }>;
        statuses?: Array<{ status?: string; errors?: Array<{ code?: number; title?: string; error_data?: { details?: string } }> }>;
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

  for (const { value } of (corpo.entry ?? []).flatMap((e) => e.changes ?? [])) {
    if (value?.metadata?.phone_number_id !== env.WHATSAPP_PHONE_NUMBER_ID) continue;
    for (const s of value?.statuses ?? []) {
      if (s.status === "failed") console.error("[whatsapp] não entregue:", s.errors?.[0]?.code, s.errors?.[0]?.title, s.errors?.[0]?.error_data?.details ?? "");
    }
    for (const m of value?.messages ?? []) {
      if (!m.id || !m.from || !configurado()) continue;
      // Sempre 200 depois da assinatura: a resposta é cortesia, e um erro nela faria a Meta
      // reenviar o lote por até 7 dias.
      try {
        await atender(m.id, m.from, m.type === "text" ? (m.text?.body ?? "") : "", m.button?.payload);
      } catch (err) {
        console.error("[whatsapp] resposta automática falhou", err instanceof Error ? err.message : err);
      }
    }
  }
  return NextResponse.json({ recebido: true });
}

async function atender(id: string, de: string, texto: string, botao?: string): Promise<void> {
  if (!(await primeiraVez(`msg:${createHash("sha256").update(id).digest("hex")}`, "RECEBIDA"))) return;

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

  const dia = new Date().toISOString().slice(0, 10);
  const quem = createHash("sha256").update(de).digest("hex").slice(0, 24);
  if (await primeiraVez(`resposta:${quem}:${dia}`, "RESPOSTA")) await responder(de, RESPOSTA);
}
