import "server-only";
import { db } from "@/lib/db";
import { chaveCidade } from "@/lib/regioes";

/**
 * Áreas ativas de uma cidade — a de cidade e as de bairro, se houver.
 *
 * O nome é comparado sem acento. O Postgres casa "CURITIBA" com "Curitiba" no modo
 * insensitive, mas não "Araucaria" com "Araucária", e endereço digitado à mão tem das
 * duas formas: o agendamento era recusado como fora da área e a fila de ofertas não
 * achava ninguém. Por isso a filtragem vem para o servidor — a tabela tem algumas
 * dezenas de linhas.
 */
export async function areasAtivasDaCidade(
  cidade: string,
): Promise<Array<{ id: string; bairro: string | null }>> {
  const alvo = chaveCidade(cidade);
  const todas = await db.serviceArea.findMany({
    where: { ativo: true },
    select: { id: true, cidade: true, bairro: true },
  });
  return todas
    .filter((a) => chaveCidade(a.cidade) === alvo)
    .map(({ id, bairro }) => ({ id, bairro }));
}

/**
 * Acha a ServiceArea ativa para um endereço: casa o bairro primeiro; se não houver
 * regra por bairro, cai para a área a nível de cidade. Retorna null se a cidade não é atendida.
 */
export async function resolverServiceArea(cidade: string, bairro?: string | null): Promise<string | null> {
  const areas = await areasAtivasDaCidade(cidade);
  if (areas.length === 0) return null;

  if (bairro) {
    const alvo = bairro.trim().toLowerCase();
    const porBairro = areas.find((a) => a.bairro?.toLowerCase() === alvo);
    if (porBairro) return porBairro.id;
  }
  const nivelCidade = areas.find((a) => !a.bairro);
  return (nivelCidade ?? areas[0]).id;
}
