import "server-only";
import { db } from "@/lib/db";

/**
 * Impede duas execuções simultâneas da mesma rotina — o cron roda a cada poucos minutos, e
 * duas ao mesmo tempo poderiam cobrar a mesma cliente duas vezes. A validade evita que uma
 * execução morta no meio trave a rotina para sempre.
 */
export async function comTrava<T>(chave: string, validadeMs: number, fn: () => Promise<T>): Promise<T | null> {
  await db.setting.createMany({
    data: { chave, valor: "", descricao: "Controle interno do cron. Não editar." },
    skipDuplicates: true,
  });
  const ate = new Date(Date.now() + validadeMs).toISOString();
  const pegou = await db.setting.updateMany({
    where: { chave, valor: { lt: new Date().toISOString() } },
    data: { valor: ate },
  });
  if (pegou.count === 0) return null;
  try {
    return await fn();
  } finally {
    await db.setting.updateMany({ where: { chave, valor: ate }, data: { valor: "" } });
  }
}
