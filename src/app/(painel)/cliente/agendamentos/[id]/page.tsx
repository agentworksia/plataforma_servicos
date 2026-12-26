import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatDuracao, formatData, formatInstante, formatBRL, minutosParaHora } from "@/lib/format";
import { LABEL_METODO, LABEL_SERVICO, STATUS_BOOKING, STATUS_PAGAMENTO } from "@/lib/bookings/display";
import { avaliarServico, cancelarAgendamento, trocarFormaDePagamento } from "@/lib/bookings/cliente-actions";
import { HORAS_MINIMAS_PARA_CANCELAR, situacaoDoCancelamento } from "@/lib/bookings/cancelamento";
import { getSettingNumber } from "@/lib/settings";
import { ActionForm } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";

export const metadata: Metadata = { title: "Agendamento" };

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-areia-100 py-2 text-sm last:border-0">
      <span className="text-areia-500">{rotulo}</span>
      <span className="text-right text-areia-900">{children}</span>
    </div>
  );
}

export default async function AgendamentoDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("CLIENTE");
  const cliente = await db.clientProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  const { id } = await params;

  const b = await db.booking.findFirst({
    where: { id, clientId: cliente?.id },
    select: {
      id: true,
      tipoServico: true,
      data: true,
      inicioMin: true,
      duracaoMinutos: true,
      status: true,
      seriesId: true,
      valorServico: true,
      valorExtras: true,
      taxaPlataforma: true,
      valorTotal: true,
      observacoesCliente: true,
      concluidoEm: true,
      criadoEm: true,
      address: true,
      professional: { select: { user: { select: { name: true } } } },
      metodoPagamento: true,
      pagamentoExpiraEm: true,
      payment: { select: { status: true, metodo: true, pixCopiaCola: true, checkoutUrl: true } },
      offers: { where: { status: "PENDENTE" }, select: { id: true } },
      review: { select: { nota: true, comentario: true } },
    },
  });
  if (!b) notFound();

  const st = STATUS_BOOKING[b.status];
  const cancelavel = ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "AGENDADO"].includes(b.status);
  const cancelamento = situacaoDoCancelamento(
    b.data,
    b.inicioMin,
    await getSettingNumber("PRAZO_CANCELAMENTO_SEM_CUSTO_HORAS", 24),
  );
  const pago = b.payment?.status === "PAGO_RETIDO";
  const podeAvaliar = b.status === "CONCLUIDO" && !b.review;

  return (
    <section className="space-y-6">
      <div>
        <Link href="/cliente" className="text-sm text-marinho-700 hover:underline">
          ← Meus agendamentos
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="titulo text-2xl text-marinho-900">{LABEL_SERVICO[b.tipoServico] ?? b.tipoServico}</h1>
          <Badge cor={st.cor}>{st.label}</Badge>
        </div>
      </div>

      {b.seriesId && (
        <p className="text-sm text-areia-600">
          Parte de uma série recorrente ·{" "}
          <Link href={`/cliente/series/${b.seriesId}`} className="text-marinho-700 hover:underline">
            ver todas as ocorrências
          </Link>
        </p>
      )}

      {b.status === "AGUARDANDO_PROFISSIONAL" && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Estamos procurando uma profissional para o seu horário
          {b.offers.length > 0 ? " — já enviamos uma oferta e aguardamos a resposta." : "."}
        </p>
      )}

      <div className="rounded-xl border border-areia-200 p-5">
        <Linha rotulo="Data">{formatData(b.data)}</Linha>
        <Linha rotulo="Horário">
          {minutosParaHora(b.inicioMin)} · {formatDuracao(b.duracaoMinutos)}
        </Linha>
        <Linha rotulo="Endereço">
          {b.address.logradouro}, {b.address.numero}
          {b.address.complemento ? ` · ${b.address.complemento}` : ""} — {b.address.bairro}, {b.address.cidade}
        </Linha>
        {b.professional && <Linha rotulo="Profissional">{b.professional.user.name}</Linha>}
        {b.observacoesCliente && <Linha rotulo="Observações">{b.observacoesCliente}</Linha>}
      </div>

      <div className="rounded-xl border border-areia-200 p-5">
        <h2 className="font-semibold text-areia-900">Pagamento</h2>
        <div className="mt-2">
          <Linha rotulo="Serviço">{formatBRL(b.valorServico)}</Linha>
          {b.valorExtras > 0 && <Linha rotulo="Extras">{formatBRL(b.valorExtras)}</Linha>}
          <Linha rotulo="Total">{formatBRL(b.valorTotal)}</Linha>
          <Linha rotulo="Método">{LABEL_METODO[b.payment?.metodo ?? b.metodoPagamento]}</Linha>
          <Linha rotulo="Status">{b.payment ? STATUS_PAGAMENTO[b.payment.status] : "—"}</Linha>
        </div>
        {b.payment?.status === "REEMBOLSO_RECUSADO" && (
          <p className="mt-4 rounded-botao bg-laranja-50 p-3 text-sm leading-relaxed text-laranja-700">
            O banco recusou a devolução de {formatBRL(b.valorTotal)}. Você não perde o valor: a nossa equipe já foi
            avisada e a devolução será tentada de novo. Dúvidas, fale com a gente em{" "}
            <Link href="/contato" className="underline">contato</Link>.
          </p>
        )}
        {b.payment?.status === "REEMBOLSO_PROCESSANDO" && (
          <p className="mt-4 rounded-botao bg-areia-50 p-3 text-sm leading-relaxed text-areia-700">
            A devolução de {formatBRL(b.valorTotal)} foi pedida e está em andamento.
            {b.payment.metodo === "CARTAO" && " No cartão, ela pode levar até 10 dias úteis para aparecer na fatura."}
          </p>
        )}
        {b.status === "AGUARDANDO_PAGAMENTO" && b.payment?.checkoutUrl && (
          <div className="mt-4 space-y-2">
            <a
              href={b.payment.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants(), "w-full sm:w-auto")}
            >
              Pagar {formatBRL(b.valorTotal)} {b.payment.metodo === "CARTAO" ? "com cartão de crédito" : "com Pix"}
            </a>
            {b.pagamentoExpiraEm && (
              <p className="text-sm text-areia-600">
                A profissional já aceitou e o horário está reservado para você até{" "}
                <strong>{formatInstante(b.pagamentoExpiraEm)}</strong>
                . Depois disso ele volta para a fila.
              </p>
            )}
          </div>
        )}
        {b.status === "AGUARDANDO_PAGAMENTO" && b.payment?.pixCopiaCola && (
          <div className="mt-3">
            <p className="text-sm text-areia-600">Ou copie o código Pix:</p>
            <p className="mt-1 break-all rounded bg-areia-100 p-2 text-xs text-areia-600">{b.payment.pixCopiaCola}</p>
          </div>
        )}
        {b.status === "AGUARDANDO_PAGAMENTO" && b.payment && (
          <ActionForm
            key={b.payment.metodo}
            action={trocarFormaDePagamento}
            className="mt-4"
            submitLabel={b.payment.metodo === "CARTAO" ? "Prefiro pagar com Pix" : "Prefiro pagar com cartão de crédito"}
            pendingLabel="Trocando…"
            variant="outline"
          >
            <input type="hidden" name="bookingId" value={b.id} />
            <input type="hidden" name="metodo" value={b.payment.metodo === "CARTAO" ? "PIX" : "CARTAO"} />
          </ActionForm>
        )}
      </div>

      {b.review && (
        <div className="rounded-xl border border-areia-200 p-5 text-sm">
          <h2 className="font-semibold text-areia-900">Sua avaliação</h2>
          <p className="mt-1 text-areia-700">
            <strong>{b.review.nota}/5</strong>
            {b.review.comentario ? ` — "${b.review.comentario}"` : ""}
          </p>
        </div>
      )}

      {podeAvaliar && (
        <div className="rounded-xl border border-areia-200 p-5">
          <h2 className="font-semibold text-areia-900">Avaliar o serviço</h2>
          <ActionForm action={avaliarServico} submitLabel="Enviar avaliação" className="mt-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-areia-800" htmlFor="nota">
                Nota
              </label>
              <select id="nota" name="nota" defaultValue="5" className="flex h-10 w-full rounded-lg border border-areia-300 bg-white px-3 text-sm">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} — {["", "péssimo", "ruim", "ok", "bom", "excelente"][n]}
                  </option>
                ))}
              </select>
            </div>
            <Textarea name="comentario" maxLength={500} placeholder="Comentário (opcional)" />
          </ActionForm>
        </div>
      )}

      {cancelavel && !cancelamento.aberto && (
        <p className="text-sm leading-relaxed text-areia-600">
          O cancelamento pelo site vai até {HORAS_MINIMAS_PARA_CANCELAR} horas antes do serviço. Se precisar, fale com a
          gente em <Link href="/contato" className="underline">contato</Link>.
        </p>
      )}

      {cancelavel && cancelamento.aberto && (
        <div className="rounded-xl border border-areia-200 p-5">
          <h2 className="font-semibold text-areia-900">Cancelar</h2>
          <p className="mt-1 text-sm text-areia-600">
            Você pode cancelar por aqui até <strong>{formatInstante(cancelamento.limite)}</strong>.{" "}
            {!pago
              ? "Como nada foi pago, não há custo."
              : cancelamento.semCusto
                ? `O valor é devolvido por inteiro se você cancelar até ${formatInstante(cancelamento.limiteSemCusto)}. Depois disso, não há reembolso.`
                : "O prazo para reembolso já terminou: cancelando agora, o valor pago não é devolvido."}
          </p>
          <ActionForm
            action={cancelarAgendamento}
            submitLabel="Cancelar agendamento"
            variant="danger"
            className="mt-3"
            confirm={
              pago && !cancelamento.semCusto
                ? `Cancelar sem reembolso? Os ${formatBRL(b.valorTotal)} pagos não serão devolvidos.`
                : "Confirmar o cancelamento deste agendamento?"
            }
          >
            <input type="hidden" name="bookingId" value={b.id} />
            <input
              name="motivo"
              placeholder="Motivo (opcional)"
              className="flex h-10 w-full rounded-lg border border-areia-300 bg-white px-3 text-sm"
            />
          </ActionForm>
        </div>
      )}
    </section>
  );
}
