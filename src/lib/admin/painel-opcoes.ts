// Opções do painel de dashboards. Separado de painel.ts de propósito: aquele é
// "server-only" por causa do banco, e o seletor é componente de cliente.

import type { ServiceType } from "@/generated/prisma/enums";

export const DIMENSOES = [
  { value: "servico", label: "Tipo de serviço" },
  { value: "cidade", label: "Cidade" },
  { value: "profissional", label: "Profissional" },
  { value: "mes", label: "Mês" },
] as const;
export type Dimensao = (typeof DIMENSOES)[number]["value"];

export const PERIODOS = [
  { value: "mes", label: "Este mês", dias: null },
  { value: "30d", label: "30 dias", dias: 30 },
  { value: "90d", label: "90 dias", dias: 90 },
  { value: "12m", label: "12 meses", dias: 365 },
  { value: "tudo", label: "Tudo", dias: null },
] as const;
export type Periodo = (typeof PERIODOS)[number]["value"];

/** A diária padrão se divide por duração; os outros serviços, não. */
export const TIPOS = [
  { value: "h4", label: "Diária de 4 h", tipo: "DIARIA_PADRAO", minutos: 240 },
  { value: "h6", label: "Diária de 6 h", tipo: "DIARIA_PADRAO", minutos: 360 },
  { value: "h8", label: "Diária de 8 h", tipo: "DIARIA_PADRAO", minutos: 480 },
  { value: "passadoria", label: "Passadoria", tipo: "PASSADORIA", minutos: null },
  { value: "corporativa", label: "Corporativa", tipo: "CORPORATIVA", minutos: null },
  { value: "obra", label: "Pós-obra", tipo: "POS_OBRA", minutos: null },
  { value: "dog", label: "Dog walker", tipo: "DOG_WALKER", minutos: null },
] as const satisfies readonly { value: string; label: string; tipo: ServiceType; minutos: number | null }[];
export type Tipo = (typeof TIPOS)[number]["value"];

export const PLANOS_FILTRO = [
  { value: "todas", label: "Todas" },
  { value: "emdia", label: "Em dia" },
  { value: "semplano", label: "Atrasada ou sem plano" },
] as const;
export type PlanoFiltro = (typeof PLANOS_FILTRO)[number]["value"];

export const ORDENS = [
  { value: "diarias", label: "Quem fez mais diárias" },
  { value: "valor", label: "Quem trouxe mais dinheiro" },
] as const;
export type Ordem = (typeof ORDENS)[number]["value"];

/** Valor da URL, ou o padrão quando não é uma das opções. */
export function opcao<T extends string>(opcoes: readonly { value: T }[], v: string | undefined, padrao: T): T {
  return opcoes.find((o) => o.value === v)?.value ?? padrao;
}
