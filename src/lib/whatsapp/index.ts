import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { registrarAviso } from "@/lib/avisos/registro";
import { modelo as buscarModelo, MODELOS, RODAPE, type NomeModelo } from "./modelos";

const GRAPH = "https://graph.facebook.com/v27.0";
const IDIOMA = "pt_BR";

type Resposta = Record<string, unknown>;

class ErroDaMeta extends Error {
  constructor(readonly codigo: number | undefined, mensagem: string) {
    super(mensagem);
  }
}

export function configurado(): boolean {
  return !!env.WHATSAPP_ACCESS_TOKEN && !!env.WHATSAPP_PHONE_NUMBER_ID;
}

async function chamar(caminho: string, corpo?: unknown): Promise<Resposta> {
  const r = await fetch(`${GRAPH}/${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const json = (await r.json().catch(() => ({}))) as Resposta;
  if (!r.ok) {
    const e = json.error as { code?: number; message?: string } | undefined;
    throw new ErroDaMeta(e?.code, `Meta ${r.status} (código ${e?.code ?? "?"}): ${e?.message ?? r.statusText}`);
  }
  return json;
}

function idDaMensagem(r: Resposta): string | undefined {
  return (r.messages as Array<{ id?: string }> | undefined)?.[0]?.id;
}

/**
 * Celular do cadastro só com DDD + número. A Meta identifica celulares antigos do Brasil sem o
 * nono dígito (55 41 9136-0162), então quem escreve para nós pode chegar assim.
 */
export function celularLocal(numero: string): string | null {
  let d = numero.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  return /^[1-9]{2}9\d{8}$/.test(d) ? d : null;
}

/** Verdadeiro só na primeira vez que a chave aparece. */
export async function primeiraVez(chave: string, tipo: string): Promise<boolean> {
  const { count } = await db.webhookEvento.createMany({
    data: { provider: "whatsapp", eventoId: chave, tipo },
    skipDuplicates: true,
  });
  return count > 0;
}

/**
 * Setting.WHATSAPP_ENVIO em "desligado" (padrão) para toda chamada à Meta: aviso, resposta e as
 * consultas da rotina. Receber mensagem continua funcionando.
 */
export async function envioLigado(): Promise<boolean> {
  return configurado() && (await getSetting("WHATSAPP_ENVIO", "desligado")) !== "desligado";
}

/**
 * Com "ligado" todos recebem. Com um celular, só ele: é o teste com o número real antes de
 * escrever para clientes.
 */
async function liberadoPara(celular: string): Promise<boolean> {
  const modo = await getSetting("WHATSAPP_ENVIO", "desligado");
  return modo === "ligado" || celularLocal(modo) === celular;
}

/**
 * Manda um aviso. Nunca lança: o e-mail continua sendo enviado em paralelo e nenhum
 * agendamento pode falhar por causa de uma mensagem.
 */
export async function enviarModelo(
  destino: { telefone: string | null; whatsappRecusadoEm: Date | null },
  modelo: NomeModelo,
  valores: string[],
  /** O que cada botão de resposta devolve ao webhook, na ordem de `respostas`. */
  respostas: string[] = [],
  /** Serviço a que o aviso se refere, para aparecer no painel. */
  bookingId?: string,
): Promise<void> {
  if (!configurado() || !destino.telefone || destino.whatsappRecusadoEm) return;
  try {
    const celular = celularLocal(destino.telefone);
    if (!celular || !(await liberadoPara(celular))) return;
    const r = await chamar(`${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: `55${celular}`,
      type: "template",
      template: {
        name: modelo,
        language: { code: IDIOMA },
        components: [
          {
            type: "body",
            // Quebra de linha ou espaços em sequência fazem a Meta recusar a mensagem inteira.
            parameters: valores.map((v) => ({ type: "text", text: v.replace(/\s+/g, " ").trim() || "—" })),
          },
          ...respostas.map((payload, i) => ({
            type: "button",
            sub_type: "quick_reply",
            index: String(i),
            parameters: [{ type: "payload", payload }],
          })),
        ],
      },
    });
    // Aceito pela Meta não é entregue: o webhook completa o status.
    await registrarAviso({ bookingId, canal: "WHATSAPP", tipo: modelo, destino: celular, status: "ENVIADA", externoId: idDaMensagem(r) });
  } catch (err) {
    console.error("[whatsapp] envio falhou", modelo, err instanceof Error ? err.message : err);
    await registrarAviso({
      bookingId,
      canal: "WHATSAPP",
      tipo: modelo,
      destino: celularLocal(destino.telefone),
      status: "FALHOU",
      codigo: err instanceof ErroDaMeta ? err.codigo : undefined,
      motivo: err instanceof Error ? err.message : "erro desconhecido",
    });
  }
}

/** Celulares da administração em Setting.WHATSAPP_ADMINS, separados por vírgula. */
export async function enviarAosAdmins(modelo: NomeModelo, valores: string[], menos?: string): Promise<void> {
  if (!configurado()) return;
  const celulares = (await getSetting("WHATSAPP_ADMINS", "")).split(",").map(celularLocal).filter((c) => c !== null && c !== menos);
  await Promise.all(
    [...new Set(celulares)].map((telefone) => enviarModelo({ telefone, whatsappRecusadoEm: null }, modelo, valores)),
  );
}

/** Texto livre: a Meta só entrega até 24 h depois da última mensagem da pessoa. Devolve o id da mensagem. */
export async function responder(para: string, texto: string): Promise<string | null> {
  if (!(await envioLigado())) return null;
  const r = await chamar(`${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "text",
    text: { preview_url: false, body: texto },
  });
  return idDaMensagem(r) ?? null;
}

/**
 * Deixa a conta da Meta pronta: registra o número, liga os avisos de mensagem recebida e
 * cadastra os modelos que faltam. Roda de hora em hora até todos serem aprovados. Fica aqui, e
 * não num script, porque o token só existe na Vercel.
 */
export async function preparar(): Promise<Record<string, string> | null> {
  const conta = env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!conta || !(await envioLigado())) return null;
  const versao = createHash("sha256")
    .update(`${conta}:${env.WHATSAPP_PHONE_NUMBER_ID}:${Object.keys(MODELOS).join()}`)
    .digest("hex")
    .slice(0, 16);
  const pronto = await db.webhookEvento.findUnique({
    where: { provider_eventoId: { provider: "whatsapp", eventoId: `pronto:${versao}` } },
  });
  if (pronto) return null;
  if (!(await primeiraVez(`preparo:${new Date().toISOString().slice(0, 13)}`, "PREPARO"))) return null;

  const situacao: Record<string, string> = {};
  const passo = async (nome: string, fn: () => Promise<string>) => {
    try {
      situacao[nome] = await fn();
    } catch (err) {
      situacao[nome] = `erro: ${err instanceof Error ? err.message : "desconhecido"}`;
      console.error("[whatsapp] preparo", nome, situacao[nome]);
    }
  };

  await passo("numero", async () => {
    const n = await chamar(`${env.WHATSAPP_PHONE_NUMBER_ID}?fields=platform_type`);
    if (n.platform_type === "CLOUD_API") return "registrado";
    if (!/^\d{6}$/.test(env.WHATSAPP_PIN ?? "")) return "falta WHATSAPP_PIN com 6 dígitos";
    // São 10 tentativas a cada 72 h; estourar bloqueia o número por mais 72 h.
    const janela = Math.floor(Date.now() / (8 * 3600_000));
    if (!(await primeiraVez(`registro:${env.WHATSAPP_PHONE_NUMBER_ID}:${janela}`, "REGISTRO"))) return "aguardando nova tentativa";
    await chamar(`${env.WHATSAPP_PHONE_NUMBER_ID}/register`, { messaging_product: "whatsapp", pin: env.WHATSAPP_PIN });
    return "registrado";
  });
  await passo("recebimento", async () => {
    await chamar(`${conta}/subscribed_apps`, {});
    return "ligado";
  });
  await passo("modelos", async () => {
    const lista = await chamar(`${conta}/message_templates?fields=name,status,language&limit=200`);
    const existentes = new Map(
      ((lista.data as Array<{ name: string; status: string; language: string }> | undefined) ?? [])
        .filter((m) => m.language === IDIOMA)
        .map((m) => [m.name, m.status]),
    );
    for (const nome of Object.keys(MODELOS) as NomeModelo[]) {
      const m = buscarModelo(nome);
      const status = existentes.get(nome);
      if (status) {
        situacao[nome] = status;
        continue;
      }
      await passo(nome, async () => {
        const criado = await chamar(`${conta}/message_templates`, {
          name: nome,
          language: IDIOMA,
          category: "UTILITY",
          components: [
            { type: "BODY", text: m.texto, example: { body_text: [m.exemplo] } },
            { type: "FOOTER", text: RODAPE },
            {
              type: "BUTTONS",
              // A Meta recusa resposta e link intercalados: respostas primeiro, link depois.
              buttons: [
                ...(m.respostas ?? []).map((text) => ({ type: "QUICK_REPLY", text })),
                ...(m.semPainel
                  ? []
                  : [{ type: "URL", text: "Abrir meu painel", url: `${env.NEXT_PUBLIC_APP_URL}/${m.painel}` }]),
              ],
            },
          ],
        });
        return String(criado.status ?? "PENDING");
      });
    }
    return "conferidos";
  });

  const completo =
    situacao.numero === "registrado" &&
    situacao.recebimento === "ligado" &&
    Object.keys(MODELOS).every((nome) => situacao[nome] === "APPROVED");
  if (completo) await primeiraVez(`pronto:${versao}`, "PREPARO");
  return situacao;
}

type Entidade = {
  entity_type?: string;
  can_send_message?: string;
  errors?: Array<{ error_code?: number; error_description?: string; possible_solution?: string }>;
  additional_info?: string[];
};

/**
 * Pergunta à Meta, de hora em hora, se a conta pode enviar. O envio barrado só devolve um
 * código genérico; aqui vem o motivo e a solução sugerida.
 */
export async function conferirLiberacao(): Promise<string | null> {
  if (!(await envioLigado())) return null;
  if (!(await primeiraVez(`liberacao:${new Date().toISOString().slice(0, 13)}`, "LIBERACAO"))) return null;
  const r = await chamar(`${env.WHATSAPP_PHONE_NUMBER_ID}?fields=health_status`);
  const saude = r.health_status as { can_send_message?: string; entities?: Entidade[] } | undefined;
  const motivos = (saude?.entities ?? [])
    .filter((e) => e.can_send_message !== "AVAILABLE")
    .map((e) => {
      const erros = (e.errors ?? []).map((x) => `${x.error_code} ${x.error_description} Solução: ${x.possible_solution}`);
      return `${e.entity_type} ${e.can_send_message}: ${[...erros, ...(e.additional_info ?? [])].join(" | ")}`;
    });
  const resumo = [saude?.can_send_message ?? "sem resposta", ...motivos].join(" || ");
  if (saude?.can_send_message !== "AVAILABLE") console.warn("[whatsapp] liberação:", resumo);
  return resumo;
}
