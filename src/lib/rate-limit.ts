import "server-only";
import { headers } from "next/headers";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Rate limiting das server actions anônimas (login, recuperação, cadastro) com Upstash Redis.
 *
 * As env vars vêm da integração Upstash na Vercel (padrão KV): KV_REST_API_URL / KV_REST_API_TOKEN.
 *
 * **Falha ABERTO de propósito:** sem Redis configurado (ex.: `npm run dev` local sem as vars) ou
 * se o Redis cair, libera e só loga. Indisponibilidade de infra não pode trancar uma cliente real
 * fora do login — a barreira é contra abuso, não um ponto único de falha do site.
 */

type Janela = `${number} s` | `${number} m` | `${number} h`;

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const cache = new Map<string, Ratelimit>();

function limiter(nome: string, tentativas: number, janela: Janela): Ratelimit | null {
  if (!redis) return null;
  const chave = `${nome}:${tentativas}:${janela}`;
  let rl = cache.get(chave);
  if (!rl) {
    rl = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(tentativas, janela),
      prefix: `rl:${nome}`,
      analytics: false,
    });
    cache.set(chave, rl);
  }
  return rl;
}

/**
 * `true` = pode seguir; `false` = estourou o limite. Veja a nota de "falha aberto" no topo.
 */
export async function dentroDoLimite(
  nome: string,
  identificador: string,
  tentativas: number,
  janela: Janela,
): Promise<boolean> {
  const rl = limiter(nome, tentativas, janela);
  if (!rl) return true;
  try {
    const { success } = await rl.limit(identificador);
    return success;
  } catch (err) {
    console.error("[rate-limit] Redis indisponível, liberando", nome, err);
    return true;
  }
}

/** IP a partir de um objeto Headers (ex.: o `request` do authorize do Auth.js). */
export function ipDeHeaders(h: Headers): string {
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "desconhecido";
}

/** IP do pedido, lido dos headers que a Vercel preenche (para server actions). */
export async function ipDoPedido(): Promise<string> {
  return ipDeHeaders(await headers());
}
