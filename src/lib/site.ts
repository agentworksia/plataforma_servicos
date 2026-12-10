/**
 * Endereço público do site. Sai de `NEXT_PUBLIC_APP_URL` quando existe — é a mesma
 * variável que os links dos e-mails usam — e cai no domínio de produção quando não.
 *
 * Não usa `lib/env.ts` de propósito: aquele arquivo é server-only, e isto precisa valer
 * também no `metadataBase` e no sitemap.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL ?? "https://primediarias.com.br"
).replace(/\/+$/, "");
