import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/dal";
import { montarPainel, type LinhaDimensao } from "@/lib/admin/painel";
import { montarDiaristas } from "@/lib/admin/diaristas";
import { cidadesDosAgendamentos, janelaDo, ondeServico } from "@/lib/admin/filtros";
import { DIMENSOES, opcao, ORDENS, PERIODOS, PLANOS_FILTRO, TIPOS } from "@/lib/admin/painel-opcoes";
import { formatBRL, formatNota } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { FiltroLista, FiltroPeriodo, type Filtros } from "./seletor";
import { Cartoes, Podio, QuemTrouxe, TabelaCompleta } from "./diaristas";

export const metadata: Metadata = { title: "Dashboards" };

export default async function AdminDashboardsPage({
  searchParams,
}: {
  searchParams: Promise<Partial<Record<keyof Filtros, string>>>;
}) {
  await requireRole("ADMIN");
  const p = await searchParams;
  const cidades = await cidadesDosAgendamentos();

  const periodo = opcao(PERIODOS, p.periodo, "tudo");
  const dimensao = opcao(DIMENSOES, p.dimensao, "servico");
  const plano = opcao(PLANOS_FILTRO, p.plano, "todas");
  const ordem = opcao(ORDENS, p.ordem, "diarias");
  const tipo = TIPOS.find((t) => t.value === p.servico) ?? null;
  const cidade = cidades.find((c) => c.value === p.cidade) ?? null;
  const filtros: Filtros = {
    periodo, dimensao, plano, ordem, servico: tipo?.value ?? "", cidade: cidade?.value ?? "",
  };

  const janela = janelaDo(periodo);
  const servico = ondeServico(tipo?.value ?? null, cidade);
  const [painel, todas] = await Promise.all([
    montarPainel(dimensao, janela, servico, cidades),
    montarDiaristas(janela, servico, ordem),
  ]);
  const diaristas = todas.filter((d) => plano === "todas" || d.emDia === (plano === "emdia"));
  const unidade = tipo?.value === "dog" ? { um: "passeio", varios: "passeios" } : { um: "diária", varios: "diárias" };
  const feitas = diaristas.reduce((s, d) => s + d.feitas, 0);
  const semMensalidade = !!(tipo || cidade);
  const mensalidades = todas.reduce((s, d) => s + d.mensalidades, 0);
  const maior = Math.max(1, ...painel.linhas.map((l) => l.faturamento));
  const rotuloDimensao = DIMENSOES.find((x) => x.value === dimensao)!.label;

  return (
    <section className="space-y-8">
      <div>
        <h1 className="titulo text-2xl text-marinho-900">Dashboards</h1>
        <p className="mt-1 max-w-3xl text-areia-600">
          O que cada diarista fez, quanto trouxe e como está o dinheiro da plataforma.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <FiltroPeriodo filtros={filtros} />
        <FiltroLista
          chave="servico"
          rotulo="Serviço"
          filtros={filtros}
          opcoes={[{ value: "", label: "Todos os serviços" }, ...TIPOS]}
        />
        <FiltroLista
          chave="cidade"
          rotulo="Cidade"
          filtros={filtros}
          opcoes={[{ value: "", label: "Todas as cidades" }, ...cidades]}
        />
      </div>

      {/* Diaristas -------------------------------------------------------- */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="titulo text-xl text-marinho-900">Nossas diaristas</h2>
            <p className="mt-1 text-sm text-areia-600">
              {feitas} {feitas === 1 ? unidade.um : unidade.varios} até aqui. Cada bloquinho é um serviço concluído.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <FiltroLista chave="plano" rotulo="Assinatura" filtros={filtros} opcoes={PLANOS_FILTRO} />
            <FiltroLista chave="ordem" rotulo="Classificar por" filtros={filtros} opcoes={ORDENS} />
          </div>
        </div>
        {diaristas.length === 0 ? (
          <EmptyState titulo="Nenhuma diarista aqui" descricao="Troque o filtro de assinatura para ver as outras." />
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Podio diaristas={diaristas} ordem={ordem} unidade={unidade} />
              <QuemTrouxe diaristas={diaristas} semMensalidade={semMensalidade} />
            </div>
            <Cartoes diaristas={diaristas} unidade={unidade} />
            <TabelaCompleta diaristas={diaristas} unidade={unidade} />
          </>
        )}
      </div>

      <h2 className="titulo text-xl text-marinho-900">Dinheiro e operação</h2>

      {/* Financeiro: a margem é o número que importa, o resto apoia ------- */}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr_1fr]">
        <div className="rounded-cartao border border-areia-200 bg-white p-6">
          <p className="text-sm text-areia-600">Comissão da plataforma</p>
          <p className="numeros titulo mt-2 text-4xl text-marinho-900">{formatBRL(painel.margem)}</p>
          <p className="mt-2 text-xs leading-relaxed text-areia-500">
            Sobre {painel.servicosConcluidos} serviços concluídos.
            {mensalidades > 0 && ` As mensalidades das diaristas somam mais ${formatBRL(mensalidades)}.`}
          </p>
        </div>

        <div className="rounded-cartao border border-areia-200 bg-white p-6">
          <p className="text-sm text-areia-600">Entrou</p>
          <p className="numeros titulo-secao mt-2 text-2xl text-areia-900">{formatBRL(painel.entrada)}</p>
          <p className="mt-2 text-xs leading-relaxed text-areia-500">
            Pagamentos confirmados, já descontado o que foi reembolsado.
          </p>
        </div>

        <div className="rounded-cartao border border-areia-200 bg-white p-6">
          <p className="text-sm text-areia-600">Saiu em repasse</p>
          <p className="numeros titulo-secao mt-2 text-2xl text-areia-900">{formatBRL(painel.saida)}</p>
          <p className="mt-2 text-xs leading-relaxed text-areia-500">
            {painel.aRepassar > 0
              ? `Mais ${formatBRL(painel.aRepassar)} já são da profissional e aguardam pagamento.`
              : "Nenhum repasse pendente."}
          </p>
        </div>
      </div>

      {/* Operação --------------------------------------------------------- */}
      <div className="grid gap-px overflow-hidden rounded-cartao border border-areia-200 bg-areia-200 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador titulo="Ticket médio" valor={formatBRL(painel.ticketMedio)} />
        <Indicador
          titulo="Sem profissional"
          valor={String(painel.aguardandoProfissional)}
          nota={
            painel.aguardandoProfissional > 0
              ? "Demanda paga que ninguém aceitou ainda"
              : "Toda demanda foi atribuída"
          }
          alerta={painel.aguardandoProfissional > 0}
        />
        <Indicador
          titulo="Cancelamento"
          valor={`${painel.taxaCancelamento.toFixed(1).replace(".", ",")}%`}
          nota={`${painel.cancelados} de ${painel.cancelados + painel.linhas.reduce((s, l) => s + l.servicos, 0)}`}
        />
        <Indicador
          titulo="Avaliação média"
          valor={painel.notaMedia ? formatNota(painel.notaMedia) : "—"}
          nota={painel.totalAvaliacoes ? `${painel.totalAvaliacoes} avaliações` : "ainda sem avaliação"}
        />
      </div>

      {/* Faturamento por dimensão ----------------------------------------- */}
      <div className="rounded-cartao border border-areia-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="titulo-secao text-lg text-areia-900">Faturamento por {rotuloDimensao.toLowerCase()}</h2>
          <FiltroLista chave="dimensao" rotulo="Abrir por" filtros={filtros} opcoes={DIMENSOES} />
        </div>

        <p className="numeros mt-1 text-sm text-areia-600">{formatBRL(painel.faturamentoContratado)} contratados</p>

        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-areia-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1f6392]" aria-hidden="true" />
            Repasse à profissional
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-[#6e934c]" aria-hidden="true" />
            Taxa da plataforma
          </span>
        </div>

        {painel.linhas.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              titulo="Nenhum serviço nesse período"
              descricao="Amplie o período ou escolha outra forma de abrir os números."
            />
          </div>
        ) : (
          <ul className="mt-6 space-y-5">
            {painel.linhas.map((l) => (
              <Barra key={l.rotulo} linha={l} maior={maior} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Indicador({
  titulo,
  valor,
  nota,
  alerta,
}: {
  titulo: string;
  valor: string;
  nota?: string;
  alerta?: boolean;
}) {
  return (
    <div className="bg-white p-5">
      <p className="text-sm text-areia-600">{titulo}</p>
      <p className={`numeros titulo-secao mt-1.5 text-2xl ${alerta ? "text-red-700" : "text-areia-900"}`}>
        {valor}
      </p>
      {nota && <p className="mt-1 text-xs leading-relaxed text-areia-500">{nota}</p>}
    </div>
  );
}

function Barra({ linha, maior }: { linha: LinhaDimensao; maior: number }) {
  const largura = (linha.faturamento / maior) * 100;
  const fatiaRepasse = linha.faturamento ? (linha.repasse / linha.faturamento) * 100 : 0;

  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
        <span className="font-medium text-areia-900">{linha.rotulo}</span>
        <span className="numeros text-areia-600">
          {formatBRL(linha.faturamento)}
          <span className="text-areia-400">
            {" · "}
            {linha.servicos} {linha.servicos === 1 ? "serviço" : "serviços"} · ticket{" "}
            {formatBRL(linha.ticket)}
          </span>
        </span>
      </div>

      {/* Duas fatias com 2px de respiro entre elas, para a divisão não virar uma emenda. */}
      <div className="mt-1.5 h-2.5 w-full">
        <div className="flex h-full gap-[2px]" style={{ width: `${largura}%` }}>
          <div
            className="h-full rounded-l-[4px] bg-[#1f6392]"
            style={{ width: `${fatiaRepasse}%` }}
            title={`Repasse: ${formatBRL(linha.repasse)}`}
          />
          <div
            className="h-full flex-1 rounded-r-[4px] bg-[#6e934c]"
            title={`Taxa da plataforma: ${formatBRL(linha.taxa)}`}
          />
        </div>
      </div>
    </li>
  );
}
