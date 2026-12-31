import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatDuracao, formatData, formatBRL, formatEndereco, instanteDoServico, minutosParaHora } from "@/lib/format";
import { LABEL_SERVICO, STATUS_BOOKING } from "@/lib/bookings/display";
import { reenviarAvisos, reprocessarFila } from "@/lib/admin/bookings-actions";
import { preparaOpcoesDeDesignacao } from "@/lib/admin/designacao";
import { SELECT_GESTAO } from "@/lib/admin/gestao";
import { DesignarProfissional } from "../designar-profissional";
import { GerenciarAgendamento } from "../gerenciar-agendamento";
import { PagamentoEAvisos } from "../pagamento-e-avisos";
import { ActionForm } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { MARCA } from "@/lib/marca";
import { buttonVariants } from "@/components/ui/button";
import type { BookingStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Agendamentos" };

const FILTROS: { label: string; status?: BookingStatus }[] = [
  { label: "Aguardando", status: "AGUARDANDO_PROFISSIONAL" },
  { label: "Agendados", status: "AGENDADO" },
  { label: "Em andamento", status: "EM_ANDAMENTO" },
  { label: "Concluídos", status: "CONCLUIDO" },
  { label: "Cancelados", status: "CANCELADO" },
  { label: "Todos", status: undefined },
];

type DadosDoServico = {
  tipoServico: string;
  data: Date;
  inicioMin: number;
  duracaoMinutos: number;
  address: Parameters<typeof formatEndereco>[0] & { referencia: string | null };
  client: { user: { name: string | null } };
  professional: { user: { name: string | null; telefone: string | null } } | null;
};

/** Conversa com a profissional já com dia, horário e endereço. O admin só confere e envia. */
function linkParaProfissional(b: DadosDoServico): string | null {
  const telefone = b.professional?.user.telefone?.replace(/\D/g, "");
  if (!telefone) return null;
  const texto = [
    `Olá, ${b.professional?.user.name?.trim().split(/\s+/)[0] ?? ""}! Seu serviço da ${MARCA.nome} está confirmado.`,
    "",
    `Serviço: ${LABEL_SERVICO[b.tipoServico] ?? b.tipoServico}`,
    `Dia: ${formatData(b.data)}`,
    `Horário: ${minutosParaHora(b.inicioMin)} às ${minutosParaHora(b.inicioMin + b.duracaoMinutos)}`,
    `Endereço: ${formatEndereco(b.address)}`,
    ...(b.address.referencia ? [`Referência: ${b.address.referencia}`] : []),
    `Cliente: ${b.client.user.name ?? "—"}`,
  ].join("\n");
  return `https://wa.me/${telefone.length > 11 ? telefone : `55${telefone}`}?text=${encodeURIComponent(texto)}`;
}

export default async function AdminAgendamentosPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireRole("ADMIN");
  const { status } = await searchParams;
  const filtro = FILTROS.find((f) => f.status === status)?.status ?? (status === "TODOS" ? undefined : "AGUARDANDO_PROFISSIONAL");
  // O chip "Aguardando" junta os dois estados de espera: sem profissional e aguardando pagamento.
  const where =
    filtro === "AGUARDANDO_PROFISSIONAL"
      ? { status: { in: ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO"] as BookingStatus[] } }
      : filtro
        ? { status: filtro }
        : undefined;

  const bookings = await db.booking.findMany({
    where,
    orderBy: { data: "asc" },
    select: {
      ...SELECT_GESTAO,
      client: { select: { user: { select: { name: true } } } },
      professional: { select: { user: { select: { name: true, telefone: true } } } },
      offers: { where: { status: "PENDENTE" }, select: { professional: { select: { user: { select: { name: true } } } } } },
    },
  });

  const opcoesPara = await preparaOpcoesDeDesignacao();

  const agora = new Date();
  const DESIGNAVEL: BookingStatus[] = ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "AGENDADO"];

  return (
    <section>
      <h1 className="titulo text-2xl text-marinho-900">Agendamentos</h1>
      <p className="mt-1 text-areia-600">Acompanhe o pagamento e os avisos de cada serviço, e edite, cancele ou exclua quando precisar.</p>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {FILTROS.map((f) => {
          const ativo = f.status === filtro || (f.status === undefined && !filtro);
          return (
            <Link
              key={f.label}
              href={f.status ? `/admin/agendamentos?status=${f.status}` : "/admin/agendamentos?status=TODOS"}
              className={cn(
                "rounded-lg px-3 py-1.5 font-medium",
                ativo ? "bg-marinho-600 text-white" : "bg-areia-100 text-areia-600 hover:bg-areia-200",
              )}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-6 space-y-3">
        {bookings.length === 0 && <EmptyState titulo="Nada aqui" descricao="Ajuste o filtro acima." />}
        {bookings.map((b) => {
          const st = STATUS_BOOKING[b.status];
          const envio = b.status === "AGENDADO" || b.status === "EM_ANDAMENTO" ? linkParaProfissional(b) : null;
          return (
            <div key={b.id} className="rounded-xl border border-areia-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="text-sm">
                  <div className="font-medium text-areia-900">
                    {LABEL_SERVICO[b.tipoServico] ?? b.tipoServico} · {formatBRL(b.valorTotal)}
                  </div>
                  <div className="text-areia-500">
                    {formatData(b.data)} · {minutosParaHora(b.inicioMin)} às{" "}
                    {minutosParaHora(b.inicioMin + b.duracaoMinutos)} ({formatDuracao(b.duracaoMinutos)})
                  </div>
                  <div className="mt-1 font-medium text-areia-900">{formatEndereco(b.address)}</div>
                  {b.address.referencia && <div className="text-areia-600">Referência: {b.address.referencia}</div>}
                  <div className="text-areia-500">
                    Cliente: {b.client.user.name} · Profissional: {b.professional?.user.name ?? "—"}
                    {b.offers[0] ? ` (oferta pendente p/ ${b.offers[0].professional.user.name})` : ""}
                  </div>
                  {["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO"].includes(b.status) && instanteDoServico(b.data, b.inicioMin) <= agora && (
                    <p className="mt-1 font-medium text-laranja-700">A data deste serviço já passou. Edite, cancele ou exclua.</p>
                  )}
                </div>
                <Badge cor={st.cor}>{st.label}</Badge>
              </div>

              <PagamentoEAvisos b={b} />

              {envio && (
                <a
                  href={envio}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(buttonVariants({ size: "sm" }), "mt-3")}
                >
                  Enviar endereço à profissional no WhatsApp
                </a>
              )}

              {DESIGNAVEL.includes(b.status) && (
                <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-areia-100 pt-3">
                  {b.status === "AGUARDANDO_PROFISSIONAL" && (
                    <ActionForm action={reprocessarFila} submitLabel="Reprocessar fila" variant="outline" size="sm" className="space-y-0">
                      <input type="hidden" name="bookingId" value={b.id} />
                    </ActionForm>
                  )}
                  {b.status === "AGUARDANDO_PAGAMENTO" && (
                    <ActionForm action={reenviarAvisos} submitLabel="Reenviar avisos" variant="outline" size="sm" className="space-y-0">
                      <input type="hidden" name="bookingId" value={b.id} />
                    </ActionForm>
                  )}
                  <DesignarProfissional bookingId={b.id} atual={b.professional?.user.name} opcoes={opcoesPara(b)} />
                </div>
              )}
              <GerenciarAgendamento b={b} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
