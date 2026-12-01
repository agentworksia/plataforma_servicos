import "server-only";
import { db } from "@/lib/db";
import { areasAtivasDaCidade } from "@/lib/areas";
import { avisarOfertaNova } from "@/lib/email/notificacoes";
import { cobrancaJaValendo, exigeDestinoDeRepasse } from "@/lib/assinaturas";
import { getSetting } from "@/lib/settings";
import { calcularPontuacao } from "@/lib/ranking/pontuacao";

const STATUS_OCUPADO = ["AGENDADO", "EM_ANDAMENTO", "CONCLUIDO"] as const;

function intervalosColidem(aInicio: number, aFim: number, bInicio: number, bFim: number) {
  return aInicio < bFim && bInicio < aFim;
}

function inicioSemana(ref: Date): Date {
  const d = new Date(ref);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d;
}

/**
 * Fila de profissionais elegíveis para uma diária, em ordem de prioridade.
 * Elegibilidade: APROVADA · atende o tipo · cobre a cidade · disponível na agenda naquele
 * dia/horário · sem bloqueio · sem serviço conflitante · ainda não ofertado/recusado.
 * Ordem: pontuação interna (ver lib/ranking), com desempate por menos serviços na semana.
 * A profissional que a cliente pediu vai para o topo — desde que passe pelos mesmos filtros.
 */
export async function montarFilaDeOfertas(bookingId: string): Promise<string[]> {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: { address: true, offers: { select: { professionalId: true } } },
  });
  if (!booking) throw new Error("Agendamento não encontrado.");

  const inicio = booking.inicioMin;
  const fim = booking.inicioMin + booking.duracaoMinutos;
  const diaSemana = booking.data.getUTCDay();
  const jaOfertados = booking.offers.map((o) => o.professionalId);

  // Mensalidade em dia é condição para entrar na fila — mas só a partir da data que o
  // admin configurou, para a regra não derrubar quem já trabalhava no dia do deploy.
  const exigirAssinatura = await cobrancaJaValendo();
  const agora = new Date();

  // Resolvido aqui, e não no `where`, porque o nome da cidade do endereço pode estar sem
  // acento: casar por string dentro da query deixaria a fila vazia num serviço válido.
  const areasDaCidade = (await areasAtivasDaCidade(booking.address.cidade)).map((a) => a.id);
  if (areasDaCidade.length === 0) return [];

  const candidatos = await db.professionalProfile.findMany({
    where: {
      status: "APROVADA",
      // Só `ativaAte`, como o schema promete: é o período pago que dá acesso. Pedir
      // `status: "ATIVA"` aqui fazia um webhook de cobrança vencida tirar da fila quem
      // tinha o mês pago — e é o status que segue o período, não o contrário.
      ...(exigirAssinatura ? { assinatura: { is: { ativaAte: { gte: agora } } } } : {}),
      // Sem destino de repasse ela trabalharia sem ter como receber. Chave Pix basta —
      // é por ela que o repasse sai; a carteira Asaas é só o caminho de reserva.
      ...(exigeDestinoDeRepasse()
        ? { OR: [{ repassePixChave: { not: null } }, { asaasWalletId: { not: null } }] }
        : {}),
      id: { notIn: jaOfertados.length ? jaOfertados : ["__none__"] },
      tiposServico: { has: booking.tipoServico },
      areas: { some: { serviceAreaId: { in: areasDaCidade } } },
      disponibilidade: { some: { diaSemana, inicioMin: { lte: inicio }, fimMin: { gte: fim } } },
      excecoes: { none: { data: booking.data, tipo: "BLOQUEIO" } },
    },
    select: {
      id: true,
      userId: true,
      reviews: { select: { nota: true } },
      bookings: {
        select: { status: true, data: true, inicioMin: true, duracaoMinutos: true, canceladoPor: true },
      },
      ofertas: { select: { status: true } },
    },
  });

  const semanaRef = inicioSemana(booking.data).getTime();

  const ranqueados = candidatos
    .filter((c) => {
      const ocupados = c.bookings.filter((b) =>
        (STATUS_OCUPADO as readonly string[]).includes(b.status),
      );
      return !ocupados.some(
        (b) =>
          b.data.getTime() === booking.data.getTime() &&
          intervalosColidem(inicio, fim, b.inicioMin, b.inicioMin + b.duracaoMinutos),
      );
    })
    .map((c) => {
      const pontuacao = calcularPontuacao({
        totalAvaliacoes: c.reviews.length,
        mediaNota: c.reviews.length
          ? c.reviews.reduce((soma, r) => soma + r.nota, 0) / c.reviews.length
          : null,
        servicosConcluidos: c.bookings.filter((b) => b.status === "CONCLUIDO").length,
        ofertasRespondidas: c.ofertas.filter((o) => o.status === "ACEITA" || o.status === "RECUSADA")
          .length,
        ofertasAceitas: c.ofertas.filter((o) => o.status === "ACEITA").length,
        cancelamentosProprios: c.bookings.filter(
          (b) => b.status === "CANCELADO" && b.canceladoPor === c.userId,
        ).length,
      });

      const naSemana = c.bookings.filter(
        (b) =>
          (STATUS_OCUPADO as readonly string[]).includes(b.status) &&
          inicioSemana(b.data).getTime() === semanaRef,
      ).length;

      return { id: c.id, total: pontuacao.total, naSemana };
    })
    .sort((a, b) => b.total - a.total || a.naSemana - b.naSemana);

  const fila = ranqueados.map((r) => r.id);

  // A escolha da cliente vem antes da pontuação, mas nunca dispensa os filtros acima.
  if (booking.preferidaId && fila.includes(booking.preferidaId)) {
    return [booking.preferidaId, ...fila.filter((id) => id !== booking.preferidaId)];
  }
  return fila;
}

export type ResultadoAtribuicao =
  | { status: "OFERTA_ENVIADA"; professionalId: string; offerId: string }
  | { status: "AGUARDANDO_PROFISSIONAL" };

/** Cria uma oferta PENDENTE para o próximo da fila. Se a fila estiver vazia, mantém aguardando. */
export async function atribuirProximaDaFila(bookingId: string): Promise<ResultadoAtribuicao> {
  const fila = await montarFilaDeOfertas(bookingId);
  if (fila.length === 0) return { status: "AGUARDANDO_PROFISSIONAL" };

  const professionalId = fila[0];
  const prazoMin = Number(await getSetting("PRAZO_OFERTA_MINUTOS", "60"));
  const ordemFila = await db.bookingOffer.count({ where: { bookingId } });

  const offer = await db.bookingOffer.create({
    data: {
      bookingId,
      professionalId,
      status: "PENDENTE",
      ordemFila,
      expiraEm: new Date(Date.now() + prazoMin * 60_000),
    },
  });
  // Sem este aviso a oferta só existia no painel: quem não estava com o site aberto
  // perdia o prazo sem saber que tinha sido chamada. Falha de e-mail não invalida a
  // oferta, por isso a função engole o erro.
  await avisarOfertaNova(offer.id);
  return { status: "OFERTA_ENVIADA", professionalId, offerId: offer.id };
}
