import type { AgendamentoDoPainel } from "@/lib/admin/gestao";
import { LABEL_CANAL, motivoDaFalha, rotuloDoAviso } from "@/lib/avisos/rotulos";
import { LABEL_METODO, STATUS_PAGAMENTO } from "@/lib/bookings/display";
import { formatBRL, formatData, formatInstante, formatTelefone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { avisosManuais } from "@/lib/whatsapp/manual";
import { LinkWhatsapp } from "./link-whatsapp";

const DE_PAGAMENTO = ["cliente_pagar_servico", "cliente_prazo_acabando", "cliente_pagamento_confirmado"];

/** Antes disto os envios não eram gravados: ausência de registro não quer dizer que não saiu. */
const INICIO_DO_REGISTRO = new Date("2026-12-31T12:00:00Z");

type Aviso = AgendamentoDoPainel["avisos"][number];

function entrega(a: Aviso): string {
  if (a.status === "FALHOU") return `não chegou. ${motivoDaFalha(a)}`;
  if (a.status === "LIDA") return "lido";
  if (a.status === "ENTREGUE") return "entregue";
  // Só o aviso manual é gravado como enviado com motivo: diz quem abriu a conversa.
  if (a.motivo) return `${a.motivo}, para enviar à mão`;
  return a.canal === "EMAIL" ? "enviado" : "enviado, sem confirmação de entrega";
}

function situacao(b: AgendamentoDoPainel): { selo: string; cor: "verde" | "amarelo" | "vermelho" | "neutro"; texto: string } {
  const p = b.payment;
  if (!p) {
    if (b.status === "CANCELADO") return { selo: "Não pago", cor: "neutro", texto: "Nenhum pagamento foi recebido." };
    // O lembrete só some quando nasce outra cobrança: aqui, a anterior venceu.
    if (b.lembretePagamentoEm) {
      return {
        selo: "Não pago",
        cor: "vermelho",
        texto: `A cliente não pagou no prazo e a cobrança foi cancelada. O lembrete de pagamento foi disparado em ${formatInstante(b.lembretePagamentoEm)}.`,
      };
    }
    return { selo: "Sem cobrança", cor: "neutro", texto: "A cobrança é gerada quando uma profissional aceita o serviço." };
  }
  const forma = `${formatBRL(p.valor)} · ${LABEL_METODO[p.metodo]}`;
  if (p.status === "PAGO_RETIDO" || p.status === "LIBERADO") {
    return { selo: "Pago", cor: "verde", texto: `${forma}${p.pagoEm ? ` · pago em ${formatInstante(p.pagoEm)}` : ""}` };
  }
  if (p.status === "PENDENTE") {
    return {
      selo: "Aguardando pagamento",
      cor: "amarelo",
      texto: `${forma}${b.pagamentoExpiraEm ? ` · pagar até ${formatInstante(b.pagamentoExpiraEm)}` : ""}`,
    };
  }
  const detalhe = p.reembolsoMotivo ?? (p.reembolsadoEm ? `devolvido em ${formatInstante(p.reembolsadoEm)}` : null);
  return {
    selo: STATUS_PAGAMENTO[p.status],
    cor: p.status === "FALHOU" || p.status === "REEMBOLSO_RECUSADO" ? "vermelho" : "neutro",
    texto: detalhe ? `${forma} · ${detalhe}` : forma,
  };
}

function Lista({ avisos }: { avisos: Aviso[] }) {
  return (
    <ul className="mt-1 space-y-1 text-sm">
      {avisos.map((a) => (
        <li key={a.id} className={cn("break-words", a.status === "FALHOU" ? "text-red-700" : "text-areia-700")}>
          <span className="font-medium">{rotuloDoAviso(a.tipo)}</span> · {LABEL_CANAL[a.canal]} {entrega(a)}{" "}
          <span className="numeros text-areia-600">
            ({formatInstante(a.criadoEm)}
            {a.destino && `, ${a.canal === "EMAIL" ? a.destino : formatTelefone(a.destino)}`})
          </span>
        </li>
      ))}
    </ul>
  );
}

function EnviarPeloWhatsapp({ b }: { b: AgendamentoDoPainel }) {
  const manuais = avisosManuais(b);
  if (manuais.length === 0) return null;
  return (
    <div className="mt-3">
      <h3 className="text-sm font-medium text-areia-900">Enviar pelo WhatsApp</h3>
      <p className="text-sm text-areia-600">Abre a conversa com o texto pronto. Confira e toque em enviar.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {manuais.map((a) => (
          <LinkWhatsapp key={`${a.para}:${a.tipo}`} href={a.href} bookingId={b.id} tipo={a.tipo}>
            {`${a.rotulo} (${a.para})`}
          </LinkWhatsapp>
        ))}
      </div>
    </div>
  );
}

/** Se a cliente pagou, e se o pedido de pagamento chegou a ela por e-mail e WhatsApp. */
export function PagamentoEAvisos({ b }: { b: AgendamentoDoPainel }) {
  const s = situacao(b);
  const dePagamento = b.avisos.filter((a) => DE_PAGAMENTO.includes(a.tipo ?? ""));
  const outros = b.avisos.filter((a) => !DE_PAGAMENTO.includes(a.tipo ?? ""));
  const semRegistro = dePagamento.length === 0 && (!!b.payment || !!b.lembretePagamentoEm);
  const link = b.payment?.status === "PENDENTE" ? b.payment.checkoutUrl : null;

  return (
    <div className="mt-3 border-t border-areia-100 pt-3">
      <h3 className="text-sm font-medium text-areia-900">Pagamento</h3>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-areia-700">
        <Badge cor={s.cor}>{s.selo}</Badge>
        <span>{s.texto}</span>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" className="font-medium text-marinho-700 underline">
            Abrir a cobrança
          </a>
        )}
      </div>

      {dePagamento.length > 0 && <Lista avisos={dePagamento} />}
      {semRegistro && (
        <p className="mt-1 text-sm text-areia-600">
          Nenhum aviso de pagamento registrado.
          {b.criadoEm < INICIO_DO_REGISTRO && ` O registro de avisos começou em ${formatData(INICIO_DO_REGISTRO)}.`}
        </p>
      )}

      <EnviarPeloWhatsapp b={b} />

      {outros.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-medium text-marinho-700">Outros avisos ({outros.length})</summary>
          <Lista avisos={outros} />
        </details>
      )}

      {b.status === "CANCELADO" && b.motivoCancelamento && (
        <p className="mt-2 text-sm text-areia-700">
          Cancelado{b.canceladoEm && ` em ${formatInstante(b.canceladoEm)}`}. Motivo: {b.motivoCancelamento}
        </p>
      )}
    </div>
  );
}
