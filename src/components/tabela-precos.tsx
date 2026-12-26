"use client";

import { useState } from "react";
import { SERVICOS, MENSAGEM_POS_OBRA } from "@/lib/servicos";
import {
  ACRESCIMO_FIM_DE_SEMANA,
  duracoesDisponiveis,
  duracoesPublicadas,
  ehSobAnalise,
  precoNoDia,
} from "@/lib/pricing/tabela";
import type { GrupoDePrecos } from "@/lib/pricing/vitrine";
import { ATENDIMENTO, linkAtendimento } from "@/lib/marca";
import { formatBRLRedondo, formatDuracao } from "@/lib/format";
import { cn } from "@/lib/utils";

// A tabela por hora não comporta o passeio com cão, que é vendido por passeio e tem
// regra de fim de semana. Ele ganha um bloco próprio logo abaixo dela.
const SERVICOS_POR_HORA = SERVICOS.filter((s) => s.tipo !== "DOG_WALKER");
const DURACOES_POR_HORA = duracoesDisponiveis("DIARIA_PADRAO");
const ACRESCIMO_PASSEIO = ACRESCIMO_FIM_DE_SEMANA.DOG_WALKER ?? 0;

export function TabelaPrecos({ grupos }: { grupos: GrupoDePrecos[] }) {
  const [indice, setIndice] = useState(0);
  const grupo = grupos[indice] ?? grupos[0];
  const passeios = duracoesPublicadas(grupo.precos, "DOG_WALKER");

  return (
    <>
      <div role="group" aria-label="Região da tabela" className="mt-8 flex flex-wrap gap-2">
        {grupos.map((g, i) => {
          const ativo = g === grupo;
          return (
            <button
              key={g.titulo}
              type="button"
              aria-pressed={ativo}
              onClick={() => setIndice(i)}
              className={cn(
                "min-h-10 rounded-botao px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho-600 focus-visible:ring-offset-2",
                ativo
                  ? "bg-marinho-800 text-white"
                  : "border border-areia-300 bg-white text-areia-700 hover:border-marinho-400 hover:text-marinho-800",
              )}
            >
              {g.titulo}
            </button>
          );
        })}
      </div>
      {(grupo.cidades.length > 1 || grupo.cidades[0] !== grupo.titulo) && (
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-areia-600">
          Vale para {grupo.cidades.join(", ")}.
        </p>
      )}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-lg border-collapse text-left">
          <caption className="sr-only">Preços: {grupo.titulo}</caption>
          <thead>
            <tr className="border-b border-areia-300">
              <th className="py-3 pr-4 text-sm font-medium text-areia-600">Serviço</th>
              {DURACOES_POR_HORA.map((h) => (
                <th key={h} className="py-3 pr-4 text-sm font-medium text-areia-600">
                  {formatDuracao(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SERVICOS_POR_HORA.map((s) => (
              <tr key={s.tipo} className="border-b border-areia-200">
                <th scope="row" className="py-4 pr-4 font-medium text-areia-900">
                  {s.nome}
                </th>
                {ehSobAnalise(s.tipo) ? (
                  <td colSpan={DURACOES_POR_HORA.length} className="py-4 pr-4 text-sm text-areia-600">
                    Somente sob análise —{" "}
                    <a
                      href={linkAtendimento(MENSAGEM_POS_OBRA)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-marinho-700 underline underline-offset-2"
                    >
                      entre em contato por {ATENDIMENTO.canal}
                    </a>
                  </td>
                ) : (
                  DURACOES_POR_HORA.map((h) => {
                    const valor = precoNoDia(grupo.precos, s.tipo, h);
                    return (
                      <td key={h} className="numeros py-4 pr-4 text-marinho-800">
                        {valor === null ? (
                          <span className="text-sm text-areia-500">não disponível</span>
                        ) : (
                          formatBRLRedondo(valor)
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-6 max-w-2xl text-sm leading-relaxed text-areia-500">
        Pós-obra varia demais de uma obra para outra, então não tem preço de tabela: a equipe
        conversa com você por {ATENDIMENTO.canal} e passa o valor antes de cobrar qualquer coisa.
      </p>

      {passeios.length > 0 && (
        <div className="mt-10 grid gap-6 rounded-cartao border border-areia-200 bg-white p-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h3 className="titulo-secao text-xl text-marinho-900">Passeio com o cão</h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-areia-600">
              O dog walker é cobrado por passeio, não por hora. No sábado e no domingo o valor sobe{" "}
              {Math.round(ACRESCIMO_PASSEIO * 100)}% — e já aparece ajustado assim que você escolhe a
              data.
            </p>
          </div>
          <ul className="flex gap-3">
            {passeios.map((d) => (
              <li
                key={d}
                className="min-w-28 rounded-botao border border-areia-200 px-4 py-3 text-center"
              >
                <span className="block text-xs text-areia-600">{formatDuracao(d)}</span>
                <span className="numeros titulo-secao mt-0.5 block text-xl text-marinho-800">
                  {formatBRLRedondo(precoNoDia(grupo.precos, "DOG_WALKER", d)!)}
                </span>
                <span className="numeros mt-1 block text-xs text-areia-500">
                  fim de semana{" "}
                  {formatBRLRedondo(
                    Math.round(grupo.precos.DOG_WALKER![d]! * (1 + ACRESCIMO_PASSEIO)),
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
