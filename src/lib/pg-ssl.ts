import type { PoolConfig } from "pg";

/**
 * TLS para Postgres gerenciado (Supabase, Neon, RDS…).
 *
 * Valida a cadeia de certificação por padrão (`rejectUnauthorized: true`). Antes a verificação
 * era desligada, e com ela um MITM no caminho até o banco apresentava certificado forjado, o
 * handshake passava e dava para ler/reescrever CPF, chave Pix, hashes de senha e forjar estado
 * de pagamento. Banco local sem SSL não força TLS.
 *
 * O pooler do Supabase usa uma CA raiz **privada** (Supabase Root 2021 CA), que não está no
 * bundle do Node — sem fixá-la, `rejectUnauthorized: true` derruba a conexão com
 * "self-signed certificate in certificate chain". Por isso: ponha o PEM da CA do projeto
 * (Dashboard → Database → SSL Configuration) em `DATABASE_CA_CERT` e a verificação passa a ser
 * verify-full de verdade. Sem a variável, cai no bundle do Node (serve para Neon/RDS, que usam
 * CA pública).
 *
 * `sslmode=no-verify` continua desligando a verificação — mas só assim, de propósito e explícito,
 * nunca por acaso e nunca rebaixando um `verify-ca`/`verify-full` pedido na própria string.
 */
export function pgSsl(connectionString: string): PoolConfig["ssl"] {
  const url = connectionString.toLowerCase();
  const precisaSsl = /supabase\.|sslmode=require|sslmode=verify|neon\.tech|\.rds\.|render\.com/.test(url);
  if (!precisaSsl) return undefined;
  if (/sslmode=no-verify/.test(url)) return { rejectUnauthorized: false };
  const ca = process.env.DATABASE_CA_CERT?.trim();
  return ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: true };
}
