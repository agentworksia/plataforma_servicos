import "server-only";
import { db } from "@/lib/db";
import { DURACOES, ehSobAnalise, type Duracao, type PrecosPublicados } from "@/lib/pricing/tabela";
import { pracaPorNome } from "@/lib/regioes";

export type AreaComPrecos = {
  cidade: string;
  bairro: string | null;
  precos: PrecosPublicados;
};

/**
 * Preços em vigor, lidos de `PricingRule` — a mesma linha que `calcularPreco` cobra e que
 * o admin edita em /admin/precos. Toda tela que mostra preço sai daqui: quando a capa e o
 * agendamento liam a tabela fixa do código, a cliente via R$ 220 e era cobrada em R$ 240.
 */
export async function precosPorArea(): Promise<AreaComPrecos[]> {
  const areas = await db.serviceArea.findMany({
    where: { ativo: true },
    select: {
      cidade: true,
      bairro: true,
      pricingRules: {
        where: { ativo: true },
        select: { tipoServico: true, duracaoMinutos: true, valorBase: true, multiplicador: true },
        orderBy: [{ tipoServico: "asc" }, { duracaoMinutos: "asc" }],
      },
    },
    orderBy: { criadoEm: "asc" },
  });

  return areas.map(({ cidade, bairro, pricingRules }) => {
    const precos: PrecosPublicados = {};
    for (const r of pricingRules) {
      if (ehSobAnalise(r.tipoServico)) continue;
      if (!(DURACOES as readonly number[]).includes(r.duracaoMinutos)) continue;
      // Sem arredondar: o fator de fim de semana ainda entra, e quem arredonda é
      // `precoNoDia`, na mesma ordem de `calcularPreco`.
      (precos[r.tipoServico] ??= {})[r.duracaoMinutos as Duracao] =
        r.valorBase * Number(r.multiplicador);
    }
    return { cidade, bairro, precos };
  });
}

export type GrupoDePrecos = { titulo: string; cidades: string[]; precos: PrecosPublicados };

/**
 * Junta as cidades que têm exatamente a mesma tabela, para a capa mostrar uma aba por
 * preço e não uma por cidade. Curitiba fica sempre sozinha. Cidade que o admin precifica
 * diferente das vizinhas ganha aba própria sem ninguém mexer no código.
 */
export function agruparPorPreco(areas: AreaComPrecos[]): GrupoDePrecos[] {
  const regioes = new Map<string, Map<string, GrupoDePrecos>>();
  for (const { cidade, bairro, precos } of areas) {
    if (bairro || Object.keys(precos).length === 0) continue;
    const praca = pracaPorNome(cidade);
    const regiao =
      !praca || praca.nome === "Curitiba"
        ? cidade
        : praca.uf === "PR"
          ? "Região Metropolitana"
          : "Litoral de Santa Catarina";
    const grupos = regioes.get(regiao) ?? new Map<string, GrupoDePrecos>();
    regioes.set(regiao, grupos);
    const assinatura = JSON.stringify(precos);
    const grupo = grupos.get(assinatura);
    if (grupo) grupo.cidades.push(cidade);
    else grupos.set(assinatura, { titulo: regiao, cidades: [cidade], precos });
  }

  const ordem = ["Curitiba", "Região Metropolitana", "Litoral de Santa Catarina"];
  const posicao = (r: string) => (ordem.includes(r) ? ordem.indexOf(r) : ordem.length);
  return [...regioes.entries()]
    .sort(([a], [b]) => posicao(a) - posicao(b))
    .flatMap(([, grupos]) =>
      [...grupos.values()]
        .sort((a, b) => b.cidades.length - a.cidades.length)
        // O maior grupo leva o nome da região; os demais, o das próprias cidades.
        .map((g, i) => (i === 0 ? g : { ...g, titulo: g.cidades.join(", ") })),
    );
}
