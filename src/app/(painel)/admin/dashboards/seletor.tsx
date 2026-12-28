"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PERIODOS } from "@/lib/admin/painel-opcoes";
import { cn } from "@/lib/utils";

/** Filtros em vigor, já resolvidos no servidor. Valor vazio fica fora da URL. */
export type Filtros = Record<"periodo" | "servico" | "cidade" | "dimensao" | "plano" | "ordem", string>;

function useTrocar(filtros: Filtros) {
  const router = useRouter();
  const [trocando, iniciar] = useTransition();
  const trocar = (chave: keyof Filtros, valor: string) => {
    const pares = Object.entries({ ...filtros, [chave]: valor }).filter(([, v]) => v);
    iniciar(() => router.push(`/admin/dashboards?${new URLSearchParams(pares)}`, { scroll: false }));
  };
  return { trocar, trocando };
}

export function FiltroPeriodo({ filtros }: { filtros: Filtros }) {
  const { trocar, trocando } = useTrocar(filtros);
  return (
    <div className="space-y-1.5" role="group" aria-label="Período">
      <span className="block text-sm font-medium text-areia-800">Período</span>
      <div className={cn("flex flex-wrap gap-1", trocando && "opacity-60")}>
        {PERIODOS.map((p) => (
          <button
            key={p.value}
            type="button"
            aria-pressed={p.value === filtros.periodo}
            onClick={() => trocar("periodo", p.value)}
            className={cn(
              "h-10 rounded-botao px-3 text-sm transition-colors",
              p.value === filtros.periodo
                ? "bg-marinho-700 font-medium text-white"
                : "border border-areia-200 bg-white text-areia-600 hover:border-areia-300",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FiltroLista({
  chave,
  rotulo,
  opcoes,
  filtros,
}: {
  chave: keyof Filtros;
  rotulo: string;
  opcoes: readonly { value: string; label: string }[];
  filtros: Filtros;
}) {
  const { trocar, trocando } = useTrocar(filtros);
  return (
    <div className="space-y-1.5">
      <label htmlFor={chave} className="block text-sm font-medium text-areia-800">
        {rotulo}
      </label>
      <select
        id={chave}
        value={filtros[chave]}
        onChange={(e) => trocar(chave, e.target.value)}
        className={cn(
          "h-10 max-w-full rounded-botao border border-areia-300 bg-white px-3 text-sm text-areia-900 focus-visible:border-marinho-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho-600/25",
          trocando && "opacity-60",
        )}
      >
        {opcoes.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
