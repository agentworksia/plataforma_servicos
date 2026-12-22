import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import {
  formatDuracao,
  formatData,
  formatDiaLocal,
  formatBRL,
  formatInstante,
  hojeEmBrasilia,
  minutosAgoraEmBrasilia,
  minutosParaHora,
} from "@/lib/format";
import { LABEL_SERVICO } from "@/lib/bookings/display";
import { aceitarOferta, recusarOferta } from "@/lib/professionals/ofertas-actions";
import { concluirServico } from "@/lib/professionals/servico-actions";
import { confirmarRecebimento, recusarDesignacao } from "@/lib/professionals/designacao-actions";
import { ActionForm } from "@/components/action-form";
import { EmptyState } from "@/components/ui/empty-state";
import type { ProfessionalStatus } from "@/generated/prisma/enums";
import { ATENDIMENTO } from "@/lib/marca";
import { acessoAcabando, estaEmDia, PLANOS } from "@/lib/assinaturas";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Ofertas de serviço" };

const AVISO: Record<ProfessionalStatus, { cor: string; titulo: string; texto: string } | null> = {
  PENDENTE: {
    cor: "border-amber-300 bg-amber-50 text-amber-900",
    titulo: "Cadastro em análise",
    texto: "Estamos conferindo seus dados e documentos. Você recebe um e-mail assim que a conta for aprovada.",
  },
  REPROVADA: {
    cor: "border-red-300 bg-red-50 text-red-900",
    titulo: "Cadastro não aprovado",
    texto: `Fale com a gente por ${ATENDIMENTO.canal}: ${ATENDIMENTO.endereco}, para entender o motivo e reenviar seus dados.`,
  },
  SUSPENSA: {
    cor: "border-red-300 bg-red-50 text-red-900",
    titulo: "Conta suspensa",
    texto: `Sua conta está temporariamente suspensa. Fale com a gente por ${ATENDIMENTO.canal}: ${ATENDIMENTO.endereco}.`,
  },
  APROVADA: null,
};

export default async function ProfissionalPage() {
  const user = await requireRole("PROFISSIONAL");
  const perfil = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: {
      id: true,
      status: true,
      assinatura: { select: { plano: true, status: true, ativaAte: true, checkoutUrl: true } },
    },
  });
  const aviso = perfil ? AVISO[perfil.status] : null;
  const contaAtiva = perfil?.status === "APROVADA";

  const hoje = hojeEmBrasilia();
  const agoraMin = minutosAgoraEmBrasilia();

  const [ofertas, proximos, aConfirmar, designados] = perfil
    ? await Promise.all([
        db.bookingOffer.findMany({
          where: { professionalId: perfil.id, status: "PENDENTE", expiraEm: { gt: new Date() } },
          // Urgente primeiro: é serviço já pago que voltou à fila, com a cliente esperando.
          orderBy: [{ booking: { urgente: "desc" } }, { criadoEm: "asc" }],
          select: {
            id: true,
            expiraEm: true,
            abrangeSerie: true,
            booking: {
              select: {
                id: true,
                tipoServico: true,
                data: true,
                inicioMin: true,
                duracaoMinutos: true,
                repasseProfissional: true,
                urgente: true,
                address: { select: { bairro: true, cidade: true } },
              },
            },
          },
        }),
        db.booking.findMany({
          // AGUARDANDO_PAGAMENTO entra na lista de propósito: numa série a data já é
          // dela, mas a cliente ainda não pagou. Some da lista seria pior — ela
          // acharia que a série evaporou.
          where: {
            professionalId: perfil.id,
            status: { in: ["AGENDADO", "EM_ANDAMENTO", "AGUARDANDO_PAGAMENTO"] },
            data: { gte: hoje },
            // Designado e ainda sem confirmação dela tem seção própria, no topo.
            OR: [{ designadoEm: null }, { recebimentoConfirmadoEm: { not: null } }],
          },
          orderBy: { data: "asc" },
          select: {
            id: true,
            tipoServico: true,
            data: true,
            inicioMin: true,
            duracaoMinutos: true,
            status: true,
            address: { select: { bairro: true, cidade: true } },
          },
        }),
        // Serviço cuja data já passou e que ninguém marcou como concluído. Antes ele
        // simplesmente saía da lista de "próximos" e não havia mais nenhuma tela que o
        // alcançasse: a profissional trabalhava e não tinha onde dizer que terminou.
        db.booking.findMany({
          where: {
            professionalId: perfil.id,
            status: { in: ["AGENDADO", "EM_ANDAMENTO"] },
            data: { lt: hoje },
          },
          orderBy: { data: "desc" },
          select: {
            id: true,
            tipoServico: true,
            data: true,
            inicioMin: true,
            duracaoMinutos: true,
            status: true,
            address: { select: { bairro: true, cidade: true } },
          },
        }),
        // Serviço que o admin designou e que ela ainda não confirmou. Fica no topo do
        // painel: ela não escolheu este serviço, então precisa dizer se vai atender.
        db.booking.findMany({
          where: {
            professionalId: perfil.id,
            status: { in: ["AGENDADO", "EM_ANDAMENTO", "AGUARDANDO_PAGAMENTO"] },
            designadoEm: { not: null },
            recebimentoConfirmadoEm: null,
          },
          orderBy: { data: "asc" },
          select: {
            id: true,
            tipoServico: true,
            data: true,
            inicioMin: true,
            duracaoMinutos: true,
            repasseProfissional: true,
            recusaAte: true,
            address: { select: { bairro: true, cidade: true } },
          },
        }),
      ])
    : [[], [], [], []];

  // O botão de concluir só aparece depois da hora de término combinada: antes disso ela
  // ainda está no serviço, e um toque sem querer fecharia um serviço em andamento.
  const jaTerminou = (b: { data: Date; inicioMin: number; duracaoMinutos: number }): boolean => {
    const dia = b.data.toISOString().slice(0, 10);
    const hojeIso = hoje.toISOString().slice(0, 10);
    if (dia < hojeIso) return true;
    if (dia > hojeIso) return false;
    return agoraMin >= b.inicioMin + b.duracaoMinutos;
  };

  return (
    <section className="space-y-8">
      <div>
        <h1 className="titulo text-2xl text-marinho-900">Ofertas de serviço</h1>
        <p className="mt-1 text-areia-600">Aceite ou recuse cada oferta dentro do prazo.</p>
      </div>

      {perfil && <SituacaoPlano assinatura={perfil.assinatura} />}

      {aviso && (
        <div className={`rounded-xl border p-4 ${aviso.cor}`}>
          <p className="font-semibold">{aviso.titulo}</p>
          <p className="mt-1 text-sm">{aviso.texto}</p>
        </div>
      )}

      {designados.length > 0 && (
        <div className="space-y-3">
          <div>
            <h2 className="font-semibold text-areia-900">Designado para você — confirme</h2>
            <p className="text-sm text-areia-600">
              A plataforma reservou este serviço para você e a cliente já pagou. Confirme que
              recebeu e vai atender. Se não puder, recuse dentro do prazo — você não é obrigada a
              aceitar, e recusar não prejudica a sua pontuação.
            </p>
          </div>
          <ul className="space-y-3">
            {designados.map((b) => {
              const podeRecusar = !!b.recusaAte && b.recusaAte > new Date();
              return (
                <li key={b.id} className="rounded-xl border border-marinho-300 bg-marinho-50 p-4">
                  <div className="text-sm">
                    <div className="font-medium text-areia-900">
                      {LABEL_SERVICO[b.tipoServico] ?? b.tipoServico}
                    </div>
                    <div className="text-areia-600">
                      {formatData(b.data)} · {minutosParaHora(b.inicioMin)} ·{" "}
                      {formatDuracao(b.duracaoMinutos)} · {b.address.bairro}, {b.address.cidade}
                    </div>
                    <div className="mt-1 text-areia-700">
                      Você recebe {formatBRL(b.repasseProfissional)}
                    </div>
                    <p className="mt-2 text-xs text-areia-600">
                      {podeRecusar
                        ? `Você pode recusar até ${formatInstante(b.recusaAte!)}.`
                        : "O prazo de recusa terminou. Se não puder atender, fale com a plataforma."}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionForm
                      action={confirmarRecebimento}
                      submitLabel="Recebi, vou atender"
                      size="sm"
                      className="space-y-0"
                    >
                      <input type="hidden" name="bookingId" value={b.id} />
                    </ActionForm>
                    {podeRecusar && (
                      <ActionForm
                        action={recusarDesignacao}
                        submitLabel="Não vou poder atender"
                        variant="outline"
                        size="sm"
                        className="space-y-0"
                        confirm="Recusar esta diária? Ela volta para a fila e outra profissional pode pegar."
                      >
                        <input type="hidden" name="bookingId" value={b.id} />
                      </ActionForm>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="font-semibold text-areia-900">Ofertas pendentes</h2>
        {!contaAtiva ? (
          <EmptyState
            titulo="Ofertas pausadas"
            descricao="Enquanto a conta não estiver ativa, você não recebe nem aceita ofertas de serviço."
          />
        ) : ofertas.length === 0 ? (
          <EmptyState titulo="Sem ofertas no momento" descricao="Quando um serviço combinar com seu perfil e agenda, aparece aqui." />
        ) : (
          <ul className="space-y-3">
            {ofertas.map((o) => (
              <li key={o.id} className="rounded-xl border border-areia-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-sm">
                    <div className="font-medium text-areia-900">
                      {LABEL_SERVICO[o.booking.tipoServico] ?? o.booking.tipoServico}
                      {o.booking.urgente && (
                        <span className="ml-2 rounded bg-laranja-100 px-1.5 py-0.5 text-xs font-semibold text-laranja-700">urgente — já paga</span>
                      )}
                      {o.abrangeSerie && (
                        <span className="ml-2 rounded bg-marinho-100 px-1.5 py-0.5 text-xs text-marinho-800">série recorrente</span>
                      )}
                    </div>
                    <div className="text-areia-500">
                      {formatData(o.booking.data)} · {minutosParaHora(o.booking.inicioMin)} · {formatDuracao(o.booking.duracaoMinutos)} ·{" "}
                      {o.booking.address.bairro}, {o.booking.address.cidade}
                    </div>
                    <div className="mt-1 text-areia-700">
                      Você recebe {formatBRL(o.booking.repasseProfissional)}
                      {o.abrangeSerie ? " por serviço" : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <ActionForm action={aceitarOferta} submitLabel="Aceitar" size="sm" className="space-y-0">
                      <input type="hidden" name="offerId" value={o.id} />
                    </ActionForm>
                    <ActionForm action={recusarOferta} submitLabel="Recusar" variant="outline" size="sm" className="space-y-0">
                      <input type="hidden" name="offerId" value={o.id} />
                    </ActionForm>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {aConfirmar.length > 0 && (
        <div className="space-y-3">
          <div>
            <h2 className="font-semibold text-areia-900">Aguardando a sua confirmação</h2>
            <p className="text-sm text-areia-600">
              A data destes serviços já passou. Confirme que você fez para o repasse entrar na fila.
            </p>
          </div>
          <ul className="space-y-3">
            {aConfirmar.map((b) => (
              <li key={b.id} className="rounded-xl border border-laranja-300 bg-laranja-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-areia-900">
                      {LABEL_SERVICO[b.tipoServico] ?? b.tipoServico}, {b.address.bairro}
                    </div>
                    <div className="text-areia-600">
                      {formatData(b.data)} · {minutosParaHora(b.inicioMin)} · {formatDuracao(b.duracaoMinutos)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Link href={`/profissional/servicos/${b.id}`} className="text-marinho-700 hover:underline">
                      abrir
                    </Link>
                    <ActionForm
                      action={concluirServico}
                      submitLabel="Concluí este serviço"
                      size="sm"
                      className="space-y-0"
                      confirm="Confirmar que você fez este serviço?"
                    >
                      <input type="hidden" name="bookingId" value={b.id} />
                    </ActionForm>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="font-semibold text-areia-900">Próximos serviços</h2>
        {proximos.length === 0 ? (
          <p className="text-sm text-areia-500">Nada agendado.</p>
        ) : (
          <ul className="divide-y divide-areia-100 rounded-xl border border-areia-200">
            {proximos.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <Link href={`/profissional/servicos/${b.id}`} className="min-w-0 flex-1 hover:underline">
                  <strong>{formatData(b.data)}</strong> · {minutosParaHora(b.inicioMin)} · {formatDuracao(b.duracaoMinutos)} —{" "}
                  {LABEL_SERVICO[b.tipoServico] ?? b.tipoServico}, {b.address.bairro}
                  {b.status === "AGUARDANDO_PAGAMENTO" && (
                    <span className="mt-0.5 block text-xs text-laranja-700">
                      Reservado para você — aguardando o pagamento da cliente. Não vá ao local
                      antes da confirmação.
                    </span>
                  )}
                </Link>
                {/* Depois da hora de término, concluir é o próximo passo dela — e fica aqui,
                    sem abrir o serviço, porque é a tela que ela já tem na mão. */}
                {b.status !== "AGUARDANDO_PAGAMENTO" && jaTerminou(b) ? (
                  <ActionForm
                    action={concluirServico}
                    submitLabel="Concluí este serviço"
                    size="sm"
                    className="space-y-0"
                    confirm="Confirmar que você fez este serviço?"
                  >
                    <input type="hidden" name="bookingId" value={b.id} />
                  </ActionForm>
                ) : (
                  <span className="text-marinho-700">abrir</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type AssinaturaResumo = {
  plano: keyof typeof PLANOS;
  status: string;
  ativaAte: Date | null;
  checkoutUrl: string | null;
} | null;

/**
 * Resumo do plano no topo do painel. Antes ele só existia em /profissional/assinatura, e
 * quem deixava vencer descobria pela falta de ofertas. Quem manda é `ativaAte` (ver
 * estaEmDia), não o status: o status segue o período pago.
 */
function SituacaoPlano({ assinatura }: { assinatura: AssinaturaResumo }) {
  const emDia = estaEmDia(assinatura);
  const ate = assinatura?.ativaAte ? formatDiaLocal(assinatura.ativaAte) : null;

  let badge: { label: string; cor: "verde" | "amarelo" | "vermelho" };
  let texto: string;
  if (emDia && assinatura?.status === "CANCELADA") {
    badge = { label: "Ativo até o fim do período", cor: "amarelo" };
    texto = `Plano cancelado. Você recebe ofertas até ${ate}, depois disso o acesso encerra.`;
  } else if (emDia && assinatura?.checkoutUrl && assinatura.ativaAte && acessoAcabando(assinatura.ativaAte)) {
    badge = { label: "Mensalidade em aberto", cor: "amarelo" };
    texto = `Acesso pago até ${ate}. Pague a fatura do próximo mês para não parar de receber ofertas.`;
  } else if (emDia) {
    badge = { label: "Ativo", cor: "verde" };
    texto = `Acesso pago até ${ate}.`;
  } else if (assinatura?.status === "PENDENTE") {
    badge = { label: "Pagamento pendente", cor: "amarelo" };
    texto = "A cobrança do plano ainda não foi paga. Enquanto isso, seu perfil não recebe ofertas.";
  } else if (assinatura) {
    badge = { label: "Expirado", cor: "vermelho" };
    texto = ate
      ? `O acesso venceu em ${ate}. Sem plano em dia, seu perfil não recebe ofertas.`
      : "Sem plano em dia, seu perfil não recebe ofertas.";
  } else {
    badge = { label: "Sem plano", cor: "vermelho" };
    texto = "Você ainda não tem plano. Sem ele, seu perfil não recebe ofertas.";
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-areia-200 bg-white p-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-areia-900">
            Seu plano{assinatura ? `: ${PLANOS[assinatura.plano].nome}` : ""}
          </p>
          <Badge cor={badge.cor}>{badge.label}</Badge>
        </div>
        <p className="mt-1 text-sm text-areia-600">{texto}</p>
      </div>
      <Link href="/profissional/assinatura" className="text-sm font-medium text-marinho-700 hover:underline">
        {badge.label === "Mensalidade em aberto" ? "Pagar mensalidade" : emDia ? "Ver plano" : "Regularizar plano"}
      </Link>
    </div>
  );
}
