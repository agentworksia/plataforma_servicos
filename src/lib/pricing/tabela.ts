// Tabela INICIAL de preços: só popula PricingRule quando uma região nasce (seed ou
// /admin/regioes). O preço em vigor é o do banco, editado em /admin/precos, e as telas o
// recebem de `pricing/vitrine.ts` — nunca mostre TABELA_BASE para a cliente.
// Sem "server-only": as regras de duração e fim de semana servem a componentes de cliente.

import type { ServiceType } from "@/generated/prisma/enums";

/**
 * Durações vendidas, em minutos. Minutos e não horas porque o dog walker vende
 * meia hora — e porque a agenda já trabalha em minutos desde 00:00.
 */
export const DURACOES = [30, 60, 240, 360, 480] as const;
export type Duracao = (typeof DURACOES)[number];

/**
 * Preço em centavos por tipo e duração, na praça-base (Curitiba e RMC).
 * Duração ausente = não vendida naquele serviço.
 */
export const TABELA_BASE: Record<ServiceType, Partial<Record<Duracao, number>>> = {
  DIARIA_PADRAO: { 240: 16_000, 360: 22_000, 480: 30_000 },
  PASSADORIA: { 240: 16_000, 360: 22_000, 480: 30_000 },
  // Pós-obra não tem preço de tabela desde 18/12/2026: varia demais de uma obra para
  // outra, e o valor fixo saía errado para um dos lados. É só sob análise (SOB_ANALISE).
  POS_OBRA: {},
  CORPORATIVA: { 240: 19_000, 360: 26_500, 480: 36_000 },
  DOG_WALKER: { 30: 4_500, 60: 6_000 },
};

/**
 * Serviços sem agendamento pelo site: a cliente fala com a equipe pelo WhatsApp e o valor
 * sai de uma análise da obra. O formulário mostra o contato no lugar do resto, e o
 * servidor recusa o agendamento — não basta esconder o botão.
 */
export const SOB_ANALISE: readonly ServiceType[] = ["POS_OBRA"];

export function ehSobAnalise(tipo: ServiceType): boolean {
  return SOB_ANALISE.includes(tipo);
}

/**
 * Serviços que custam mais no sábado e no domingo, e o quanto sobe.
 * Só o passeio tem: é quando a maior parte dos pedidos cai, e é o dia em que a
 * profissional abre mão do descanso.
 */
export const ACRESCIMO_FIM_DE_SEMANA: Partial<Record<ServiceType, number>> = {
  DOG_WALKER: 0.3,
};

/** Preço de praça cai em múltiplo de R$ 5 — tabela com centavos quebrados passa desleixo. */
function arredondaParaCinco(centavos: number): number {
  return Math.round(centavos / 500) * 500;
}

/** "YYYY-MM-DD" → sábado ou domingo. Meio-dia UTC para o fuso não trocar o dia. */
export function ehFimDeSemana(dataIso: string): boolean {
  const dia = new Date(`${dataIso}T12:00:00.000Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

/** Fator aplicado ao preço do dia escolhido: 1,3 no fim de semana para quem tem acréscimo. */
export function fatorDoDia(tipo: ServiceType, dataIso?: string): number {
  const acrescimo = ACRESCIMO_FIM_DE_SEMANA[tipo];
  if (!acrescimo || !dataIso || !ehFimDeSemana(dataIso)) return 1;
  return 1 + acrescimo;
}

export function duracoesDisponiveis(tipo: ServiceType): Duracao[] {
  return DURACOES.filter((d) => TABELA_BASE[tipo][d] !== undefined);
}

export function precoDeTabela(
  tipo: ServiceType,
  duracao: Duracao,
  multiplicadorRegiao = 1,
  dataIso?: string,
): number | null {
  const base = TABELA_BASE[tipo][duracao];
  if (base === undefined) return null;
  // O arredondamento é do preço de praça. O acréscimo de fim de semana entra depois e
  // exato: 30% de R$ 45 são R$ 58,50, e arredondar isso apagaria a regra.
  return Math.round(arredondaParaCinco(base * multiplicadorRegiao) * fatorDoDia(tipo, dataIso));
}

/** Preços em vigor numa região, em centavos e ainda sem o fator do dia. Ausente = não vendido. */
export type PrecosPublicados = Partial<Record<ServiceType, Partial<Record<Duracao, number>>>>;

export function duracoesPublicadas(precos: PrecosPublicados, tipo: ServiceType): Duracao[] {
  return duracoesDisponiveis(tipo).filter((d) => precos[tipo]?.[d] !== undefined);
}

/** Mesma conta e mesmo arredondamento de `calcularPreco`, para a tela bater com a cobrança. */
export function precoNoDia(
  precos: PrecosPublicados,
  tipo: ServiceType,
  duracao: Duracao,
  dataIso?: string,
): number | null {
  const base = precos[tipo]?.[duracao];
  return base === undefined ? null : Math.round(base * fatorDoDia(tipo, dataIso));
}

/** Menor preço do tipo, para o "a partir de" da capa. Null = não vendido na região. */
export function precoMinimo(precos: PrecosPublicados, tipo: ServiceType): number | null {
  const valores = duracoesPublicadas(precos, tipo).map((d) => precoNoDia(precos, tipo, d)!);
  return valores.length ? Math.min(...valores) : null;
}
