import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatDuracao, formatData, formatBRL, minutosParaHora, formatInstante } from "@/lib/format";
import { LABEL_SERVICO, STATUS_BOOKING } from "@/lib/bookings/display";
import { reprocessarFila } from "@/lib/admin/bookings-actions";
import { cobrancaJaValendo, estaEmDia } from "@/lib/assinaturas";
import { DesignarProfissional, type OpcaoProfissional } from "../designar-profissional";
import { ActionForm } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Aguardando" };

export default async function AdminAguardandoPage() {
  await requireRole("ADMIN");

  const [bookings, aprovadas, exigirAssinatura] = await Promise.all([
    db.booking.findMany({
      where: {
        OR: [
          { status: "AGUARDANDO_PROFISSIONAL" },
          { status: "AGUARDANDO_PAGAMENTO" },
          // Designado pelo admin, pago, mas a profissional ainda não confirmou o recebimento:
          // continua "aguardando aceite" mesmo com status AGENDADO.
          { status: "AGENDADO", designadoEm: { not: null }, recebimentoConfirmadoEm: null },
        ],
      },
      orderBy: { data: "asc" },
      select: {
        id: true,
        tipoServico: true,
        data: true,
        inicioMin: true,
        duracaoMinutos: true,
        status: true,
        valorTotal: true,
        designadoEm: true,
        recusaAte: true,
        recebimentoConfirmadoEm: true,
        pagamentoExpiraEm: true,
        address: { select: { bairro: true, cidade: true } },
        client: { select: { user: { select: { name: true } } } },
        professional: { select: { user: { select: { name: true } } } },
        offers: { where: { status: "PENDENTE" }, select: { professional: { select: { user: { select: { name: true } } } } } },
      },
    }),
    db.professionalProfile.findMany({
      where: { status: "APROVADA" },
      select: { id: true, user: { select: { name: true } }, assinatura: { select: { ativaAte: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    cobrancaJaValendo(),
  ]);

  const opcoes: OpcaoProfissional[] = aprovadas.map((p) => ({
    id: p.id,
    nome: p.user.name ?? "—",
    emDia: !exigirAssinatura || estaEmDia(p.assinatura),
  }));

  return (
    <section>
      <h1 className="titulo text-2xl text-marinho-900">Aguardando</h1>
      <p className="mt-1 text-areia-600">
        Tudo que depende de alguém: pagamento da cliente ou aceite da profissional. Troque a
        profissional aqui mesmo quem foi designado e não respondeu.
      </p>

      <div className="mt-6 space-y-3">
        {bookings.length === 0 && (
          <EmptyState titulo="Nada aguardando" descricao="Nenhum serviço esperando pagamento ou aceite agora." />
        )}

        {bookings.map((b) => {
          const st = STATUS_BOOKING[b.status];
          const designadaSemConfirmar = !!b.designadoEm && !b.recebimentoConfirmadoEm;
          return (
            <div key={b.id} className="rounded-xl border border-areia-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="text-sm">
                  <div className="font-medium text-areia-900">
                    {LABEL_SERVICO[b.tipoServico] ?? b.tipoServico} · {formatBRL(b.valorTotal)}
                  </div>
                  <div className="text-areia-500">
                    {formatData(b.data)} · {minutosParaHora(b.inicioMin)} · {formatDuracao(b.duracaoMinutos)} · {b.address.bairro}, {b.address.cidade}
                  </div>
                  <div className="text-areia-500">
                    Cliente: {b.client.user.name} · Profissional: {b.professional?.user.name ?? "—"}
                  </div>
                  <p className="mt-1 text-areia-600">{descricaoSituacao(b)}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge cor={st.cor}>{st.label}</Badge>
                  {designadaSemConfirmar && b.status !== "AGUARDANDO_PROFISSIONAL" && (
                    <Badge cor="amarelo">Aguardando aceite</Badge>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-areia-100 pt-3">
                {b.status === "AGUARDANDO_PROFISSIONAL" && (
                  <ActionForm action={reprocessarFila} submitLabel="Reprocessar fila" variant="outline" size="sm" className="space-y-0">
                    <input type="hidden" name="bookingId" value={b.id} />
                  </ActionForm>
                )}
                <DesignarProfissional bookingId={b.id} atual={b.professional?.user.name} opcoes={opcoes} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

type BookingCard = {
  status: string;
  designadoEm: Date | null;
  recebimentoConfirmadoEm: Date | null;
  recusaAte: Date | null;
  pagamentoExpiraEm: Date | null;
  offers: { professional: { user: { name: string | null } } }[];
};

function descricaoSituacao(b: BookingCard): string {
  if (b.status === "AGUARDANDO_PROFISSIONAL") {
    const oferta = b.offers[0]?.professional.user.name;
    return oferta
      ? `Aguardando aceite — oferta enviada para ${oferta}.`
      : "Aguardando aceite — ninguém na fila ainda. Reprocesse ou designe à mão.";
  }
  if (b.status === "AGUARDANDO_PAGAMENTO") {
    const prazo = b.pagamentoExpiraEm ? ` (vence ${formatInstante(b.pagamentoExpiraEm)})` : "";
    const aceite = b.designadoEm && !b.recebimentoConfirmadoEm ? " A profissional ainda não confirmou." : "";
    return `Aguardando o pagamento da cliente${prazo}.${aceite}`;
  }
  // AGENDADO designado e não confirmado
  const prazo = b.recusaAte ? ` (prazo até ${formatInstante(b.recusaAte)})` : "";
  return `Pago. Aguardando a profissional confirmar o recebimento${prazo}.`;
}
