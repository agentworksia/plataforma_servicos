import "server-only";
import { db } from "@/lib/db";
import { hojeEmBrasilia } from "@/lib/format";
import { chaveCidade } from "@/lib/regioes";
import type { ServiceType } from "@/generated/prisma/enums";
import { PERIODOS, TIPOS, type Periodo, type Tipo } from "./painel-opcoes";

export type Janela = { gte: Date; lt?: Date } | undefined;

export function janelaDo(periodo: Periodo): Janela {
  if (periodo === "mes") {
    const hoje = hojeEmBrasilia();
    // 3 h UTC é a meia-noite de Brasília, e cai no mesmo dia nas colunas que só guardam a data.
    const inicio = (mes: number) => new Date(Date.UTC(hoje.getUTCFullYear(), mes, 1, 3));
    return { gte: inicio(hoje.getUTCMonth()), lt: inicio(hoje.getUTCMonth() + 1) };
  }
  const dias = PERIODOS.find((p) => p.value === periodo)?.dias ?? null;
  return dias ? { gte: new Date(Date.now() - dias * 86_400_000) } : undefined;
}

export type Cidade = { value: string; label: string; grafias: string[] };

/** Cidades com agendamento. Endereço antigo foi digitado à mão: "CURITIBA" e "Curitiba" são uma só. */
export async function cidadesDosAgendamentos(): Promise<Cidade[]> {
  const [enderecos, areas] = await Promise.all([
    db.address.findMany({ where: { bookings: { some: {} } }, distinct: ["cidade"], select: { cidade: true } }),
    db.serviceArea.findMany({ distinct: ["cidade"], select: { cidade: true } }),
  ]);
  const oficial = new Map(areas.map((a) => [chaveCidade(a.cidade), a.cidade]));
  const cidades = new Map<string, Cidade>();
  for (const { cidade } of enderecos) {
    const value = chaveCidade(cidade);
    const atual = cidades.get(value) ?? { value, label: oficial.get(value) ?? cidade, grafias: [] };
    atual.grafias.push(cidade);
    cidades.set(value, atual);
  }
  return [...cidades.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export type OndeServico = {
  tipoServico?: ServiceType;
  duracaoMinutos?: number;
  address?: { is: { cidade: { in: string[] } } };
};

export function ondeServico(tipo: Tipo | null, cidade: Cidade | null): OndeServico {
  const t = TIPOS.find((x) => x.value === tipo);
  return {
    ...(t ? { tipoServico: t.tipo } : {}),
    ...(t?.minutos ? { duracaoMinutos: t.minutos } : {}),
    ...(cidade ? { address: { is: { cidade: { in: cidade.grafias } } } } : {}),
  };
}
