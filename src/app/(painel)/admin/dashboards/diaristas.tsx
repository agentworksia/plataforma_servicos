import type { ReactNode } from "react";
import Link from "next/link";
import { Building2, HardHat, PawPrint, Shirt } from "lucide-react";
import type { Diarista } from "@/lib/admin/diaristas";
import { TIPOS, type Ordem, type Tipo } from "@/lib/admin/painel-opcoes";
import { formatBRL, formatDataCurta, formatDiaLocalCurto } from "@/lib/format";
import { STATUS_PROFISSIONAL } from "@/lib/professionals";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

/** Acima disto os bloquinhos viram uma barra: contar um a um deixa de ajudar. */
const MAX_BLOCOS = 24;

const COR_COMISSAO = "#6e934c";
const COR_MENSALIDADE = "#e8590c";

/** Cor nunca vai sozinha: cada bloco leva a duração ou um ícone. */
const VISUAL: Record<Tipo, { cor: string; marca: ReactNode }> = {
  h4: { cor: "#5580a8", marca: "4h" },
  h6: { cor: "#2d5781", marca: "6h" },
  h8: { cor: "#0f2b4c", marca: "8h" },
  passadoria: { cor: "#8a4fa3", marca: <Shirt className="size-4" /> },
  corporativa: { cor: "#6e934c", marca: <Building2 className="size-4" /> },
  obra: { cor: "#94690a", marca: <HardHat className="size-4" /> },
  dog: { cor: "#c2470a", marca: <PawPrint className="size-4" /> },
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function Bloco({ tipo }: { tipo: Tipo }) {
  return (
    <span
      aria-hidden="true"
      title={TIPOS.find((t) => t.value === tipo)!.label}
      className="numeros grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-white"
      style={{ backgroundColor: VISUAL[tipo].cor }}
    >
      {VISUAL[tipo].marca}
    </span>
  );
}

const MEDALHAS = [
  { emoji: "🥇", lugar: "1º lugar", altura: "h-44", fundo: "bg-marinho-700 text-white", ordem: "order-2" },
  { emoji: "🥈", lugar: "2º lugar", altura: "h-32", fundo: "bg-marinho-400 text-white", ordem: "order-1" },
  { emoji: "🥉", lugar: "3º lugar", altura: "h-20", fundo: "bg-marinho-200 text-marinho-900", ordem: "order-3" },
];

export type Unidade = { um: string; varios: string };

export function Podio({ diaristas, ordem, unidade }: { diaristas: Diarista[]; ordem: Ordem; unidade: Unidade }) {
  const valor = (d: Diarista) => (ordem === "valor" ? d.paraPlataforma : d.feitas);
  const top = diaristas.filter((d) => valor(d) > 0).slice(0, 3);
  return (
    <div className="flex flex-col rounded-cartao border border-areia-200 bg-white p-6">
      <h3 className="titulo-secao text-lg text-areia-900">Pódio</h3>
      <p className="text-sm text-areia-600">
        {ordem === "valor" ? "Quem trouxe mais dinheiro" : `Quem fez mais ${unidade.varios}`} com os filtros escolhidos.
      </p>
      {top.length === 0 ? (
        <p className="my-auto py-10 text-center text-areia-600">
          <span className="block text-4xl" aria-hidden="true">🧹</span>
          Ninguém subiu no pódio com esses filtros.
        </p>
      ) : (
        <ol className="mt-auto flex items-end justify-center gap-2 pt-6">
          {top.map((d, i) => {
            const m = MEDALHAS[i];
            return (
              <li key={d.id} className={cn("flex w-1/3 max-w-36 flex-col items-center text-center", m.ordem)}>
                <span className="text-3xl" role="img" aria-label={m.lugar}>
                  {m.emoji}
                </span>
                <span className="mt-1 text-sm font-medium text-areia-900">{d.nomeCurto}</span>
                <div className={cn("cresce-alto mt-2 grid w-full place-items-center rounded-t-xl px-1", m.altura, m.fundo)}>
                  <span className="numeros titulo-secao leading-tight">
                    {ordem === "valor" ? (
                      <span className="text-base sm:text-lg">{formatBRL(d.paraPlataforma)}</span>
                    ) : (
                      <>
                        <span className="text-2xl">{d.feitas}</span>
                        <span className="block text-xs font-medium">{d.feitas === 1 ? unidade.um : unidade.varios}</span>
                      </>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function QuemTrouxe({ diaristas, semMensalidade }: { diaristas: Diarista[]; semMensalidade: boolean }) {
  const linhas = diaristas.filter((d) => d.paraPlataforma > 0).sort((a, b) => b.paraPlataforma - a.paraPlataforma);
  const maior = Math.max(1, ...linhas.map((d) => d.paraPlataforma));
  const total = linhas.reduce((s, d) => s + d.paraPlataforma, 0);
  return (
    <div className="rounded-cartao border border-areia-200 bg-white p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="titulo-secao text-lg text-areia-900">Quanto cada uma trouxe</h3>
        <p className="numeros titulo-secao text-lg text-marinho-900">{formatBRL(total)}</p>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-areia-600">
        <Legenda cor={COR_COMISSAO}>Comissão dos serviços</Legenda>
        {!semMensalidade && <Legenda cor={COR_MENSALIDADE}>Mensalidades pagas</Legenda>}
      </div>
      {linhas.length === 0 ? (
        <p className="py-10 text-center text-areia-600">Nada entrou com esses filtros.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {linhas.map((d) => (
            <li key={d.id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-areia-900">{d.nomeCurto}</span>
                <span className="numeros font-medium text-areia-900">{formatBRL(d.paraPlataforma)}</span>
              </div>
              <div className="cresce-lado mt-1 flex h-3 gap-[2px]" style={{ width: `${(d.paraPlataforma / maior) * 100}%` }}>
                {d.comissao > 0 && (
                  <div
                    className="h-full rounded-[4px]"
                    style={{ backgroundColor: COR_COMISSAO, flexGrow: d.comissao }}
                    title={`Comissão: ${formatBRL(d.comissao)}`}
                  />
                )}
                {d.mensalidades > 0 && (
                  <div
                    className="h-full rounded-[4px]"
                    style={{ backgroundColor: COR_MENSALIDADE, flexGrow: d.mensalidades }}
                    title={`Mensalidades: ${formatBRL(d.mensalidades)}`}
                  />
                )}
              </div>
              {d.comissao > 0 && d.mensalidades > 0 && (
                <p className="numeros mt-0.5 text-xs text-areia-600">
                  {formatBRL(d.comissao)} de comissão + {formatBRL(d.mensalidades)} de mensalidade
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-areia-500">
        {semMensalidade
          ? "Com filtro de serviço ou cidade, as mensalidades ficam de fora."
          : "Sem descontar as taxas do Asaas."}
      </p>
    </div>
  );
}

function Legenda({ cor, children }: { cor: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-[2px]" style={{ backgroundColor: cor }} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Um bloquinho por serviço concluído, como peças de montar. */
function Pecas({ diarista: d, emBarra, maior }: { diarista: Diarista; emBarra: boolean; maior: number }) {
  const presentes = TIPOS.filter((t) => d.porTipo[t.value] > 0);
  const total = presentes.reduce((s, t) => s + d.porTipo[t.value], 0);
  if (total === 0) {
    return (
      <p className="flex min-h-8 items-center rounded-lg border border-dashed border-areia-300 px-3 py-1.5 text-sm text-areia-600">
        Nenhum serviço ainda com esses filtros
      </p>
    );
  }
  return (
    <div>
      {emBarra ? (
        <div className="cresce-lado flex h-8 gap-[2px]" style={{ width: `${Math.max(8, (total / maior) * 100)}%` }} aria-hidden="true">
          {presentes.map((t) => (
            <div
              key={t.value}
              title={`${t.label}: ${d.porTipo[t.value]}`}
              className="h-full min-w-1 rounded-[4px]"
              style={{ backgroundColor: VISUAL[t.value].cor, flexGrow: d.porTipo[t.value], flexBasis: 0 }}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1">
          {presentes.flatMap((t) =>
            Array.from({ length: d.porTipo[t.value] }, (_, i) => <Bloco key={`${t.value}${i}`} tipo={t.value} />),
          )}
        </div>
      )}
      <p className="mt-1.5 text-xs text-areia-600">{presentes.map((t) => `${d.porTipo[t.value]} × ${t.label}`).join(" · ")}</p>
    </div>
  );
}

/** Acesso pago como carga de bateria: cheia com 30 dias ou mais. */
function Bateria({ diarista: d }: { diarista: Diarista }) {
  const vencida = !d.emDia;
  const acabando = !vencida && !!d.ativaAte && d.diasRestantes <= 7;
  const carga = vencida ? 0 : d.ativaAte ? Math.max(8, Math.min(100, (d.diasRestantes / 30) * 100)) : 100;
  const texto = !d.ativaAte
    ? d.assinatura.label
    : vencida
      ? `Venceu em ${formatDiaLocalCurto(d.ativaAte)}`
      : `Expira em ${formatDiaLocalCurto(d.ativaAte)}`;
  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center" aria-hidden="true">
        <div className={cn("h-6 w-12 rounded-md border-2 p-[2px]", vencida ? "border-red-700" : "border-areia-500")}>
          <div
            className={cn("cresce-lado h-full rounded-[2px]", acabando ? "bg-laranja-500" : "bg-marinho-500")}
            style={{ width: `${carga}%` }}
          />
        </div>
        <div className={cn("h-2.5 w-1 rounded-r-sm", vencida ? "bg-red-700" : "bg-areia-500")} />
      </div>
      <div className="text-sm leading-tight">
        <p className={cn("font-medium", vencida ? "text-red-700" : "text-areia-900")}>{texto}</p>
        {!d.ativaAte && vencida && <p className="text-xs text-areia-600">Não recebe ofertas</p>}
        {d.ativaAte && (
          <p className={cn("text-xs", acabando ? "font-medium text-laranja-700" : "text-areia-600")}>
            {vencida
              ? "Assinatura atrasada: não recebe ofertas"
              : d.diasRestantes === 0
                ? "Termina hoje ou amanhã"
                : `${d.diasRestantes === 1 ? "Falta" : "Faltam"} ${plural(d.diasRestantes, "dia", "dias")}`}
          </p>
        )}
      </div>
    </div>
  );
}

const CORES_AVATAR = ["bg-marinho-100 text-marinho-800", "bg-laranja-100 text-laranja-700", "bg-areia-200 text-areia-800"];

export function Cartoes({ diaristas, unidade }: { diaristas: Diarista[]; unidade: Unidade }) {
  const servicos = (d: Diarista) => TIPOS.reduce((s, t) => s + d.porTipo[t.value], 0);
  const maior = Math.max(1, ...diaristas.map(servicos));
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {diaristas.map((d) => (
        <li key={d.id} className="flex flex-col gap-4 rounded-cartao border border-areia-200 bg-white p-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "titulo-secao grid size-12 shrink-0 place-items-center rounded-full",
                // Pela conta, não pela posição: mudar o filtro não troca a cor de ninguém.
                CORES_AVATAR[[...d.id].reduce((s, c) => s + c.charCodeAt(0), 0) % CORES_AVATAR.length],
              )}
            >
              {d.iniciais}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`/admin/profissionais/${d.id}`}
                title={d.nome}
                className="titulo-secao text-areia-900 hover:underline"
              >
                {d.nomeCurto}
              </Link>
              <p className="text-xs text-areia-600">Cadastro em {formatDiaLocalCurto(d.cadastro)}</p>
              {d.status !== "APROVADA" && (
                <Badge cor={STATUS_PROFISSIONAL[d.status].cor}>{STATUS_PROFISSIONAL[d.status].label}</Badge>
              )}
            </div>
            <p className="text-right">
              <span className="numeros titulo block text-3xl text-marinho-900">{d.feitas}</span>
              <span className="text-xs text-areia-600">{d.feitas === 1 ? unidade.um : unidade.varios}</span>
            </p>
          </div>

          <Pecas diarista={d} emBarra={maior > MAX_BLOCOS} maior={maior} />

          {d.semConfirmacao > 0 && (
            <p className="text-sm text-red-700">
              ⚠️ {plural(d.semConfirmacao, `${unidade.um} com data vencida`, `${unidade.varios} com data vencida`)} sem confirmação de conclusão
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-areia-100 pt-4">
            <Bateria diarista={d} />
            <p className="text-sm text-areia-600">
              {d.proximas > 0 ? `📅 ${plural(d.proximas, `${unidade.um} pela frente`, `${unidade.varios} pela frente`)}` : "Agenda livre"}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const capitalizada = (s: string) => s[0].toLocaleUpperCase("pt-BR") + s.slice(1);

export function TabelaCompleta({ diaristas, unidade }: { diaristas: Diarista[]; unidade: Unidade }) {
  const tipos = TIPOS.filter((t) => diaristas.some((d) => d.porTipo[t.value] > 0));
  const soma = (f: (d: Diarista) => number) => diaristas.reduce((s, d) => s + f(d), 0);
  const colunas = [
    capitalizada(unidade.varios), ...tipos.map((t) => t.label), "Pela frente", "Último serviço", "Valor dos serviços", "Comissão",
    "Mensalidades", "Trouxe", "Assinatura", "Expira em", "Cadastro",
  ];
  const linha = (d: Diarista): ReactNode[] => [
    d.feitas, ...tipos.map((t) => d.porTipo[t.value]), d.proximas, d.ultima ? formatDataCurta(d.ultima) : "—",
    formatBRL(d.valorServicos), formatBRL(d.comissao), formatBRL(d.mensalidades), formatBRL(d.paraPlataforma),
    <Badge key="a" cor={d.assinatura.cor}>{d.assinatura.label}</Badge>,
    d.ativaAte ? formatDiaLocalCurto(d.ativaAte) : "—", formatDiaLocalCurto(d.cadastro),
  ];
  const total: ReactNode[] = [
    soma((d) => d.feitas), ...tipos.map((t) => soma((d) => d.porTipo[t.value])), soma((d) => d.proximas), "",
    formatBRL(soma((d) => d.valorServicos)), formatBRL(soma((d) => d.comissao)), formatBRL(soma((d) => d.mensalidades)),
    formatBRL(soma((d) => d.paraPlataforma)), "", "", "",
  ];
  const cel = "numeros whitespace-nowrap px-4 py-3";
  return (
    <details className="rounded-cartao border border-areia-200 bg-white">
      <summary className="cursor-pointer px-5 py-4 font-medium text-marinho-800">Ver tudo em tabela</summary>
      <div className="overflow-x-auto border-t border-areia-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-areia-200 text-left text-areia-600">
              {["Profissional", ...colunas].map((c) => (
                <th key={c} className="whitespace-nowrap px-4 py-3 font-medium">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-areia-100 text-areia-700">
            {diaristas.map((d) => (
              <tr key={d.id}>
                <th scope="row" className="min-w-48 px-4 py-3 text-left font-medium text-areia-900">{d.nome}</th>
                {linha(d).map((v, i) => (
                  <td key={colunas[i]} className={cel}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-areia-200 font-medium text-areia-900">
              <th scope="row" className="px-4 py-3 text-left font-medium">Total</th>
              {total.map((v, i) => (
                <td key={colunas[i]} className={cel}>{v}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  );
}
