import "server-only";
import { db } from "@/lib/db";
import { payments } from "@/lib/payments";
import { exigeDestinoDeRepasse } from "@/lib/assinaturas";
import { LABEL_SERVICO } from "@/lib/bookings/display";
import { avisarCancelamento, avisarCobrancaACliente, avisarServicoRetirado } from "@/lib/email/notificacoes";
import { instanteDoServico } from "@/lib/format";
import { avisarNovaProfissional, avisarPagamentoConfirmado } from "@/lib/whatsapp/avisos";

/** Horas que a cliente tem para pagar depois que a profissional aceita. */
export const HORAS_PARA_PAGAR = 12;

/** Quanto antes do fim desse prazo ela é lembrada. */
const HORAS_DO_LEMBRETE = 3;

/**
 * Cria a cobrança de um agendamento que acabou de ser aceito.
 *
 * A cobrança nasce aqui, e não no agendamento, porque até alguém aceitar não se sabe se
 * existe profissional para o horário — e cobrar antes disso deixaria a cliente paga
 * esperando alguém aparecer.
 *
 * Idempotente: se já existe Payment para o booking, não cria outro. O aceite pode ser
 * reprocessado pelo admin sem gerar cobrança duplicada.
 */
export async function criarCobrancaDoAceite(bookingId: string): Promise<void> {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      tipoServico: true,
      metodoPagamento: true,
      valorTotal: true,
      repasseProfissional: true,
      payment: { select: { id: true, status: true } },
      address: { select: { cidade: true } },
      client: { select: { tipo: true, cpf: true, cnpj: true, user: { select: { name: true, email: true } } } },
      professional: { select: { repassePixChave: true } },
    },
  });
  if (!booking) throw new Error("Agendamento não encontrado.");
  if (booking.payment) {
    // Serviço que já tem cobrança e voltou à fila — é o caso da recusa de designação,
    // em que a cliente pagou e o dinheiro fica retido. Não se cobra de novo, mas o
    // status tem de refletir que está pago: sem isto o serviço ficava preso em
    // AGUARDANDO_PROFISSIONAL depois de alguém aceitar, e ela não conseguia concluir.
    if (booking.payment.status === "PAGO_RETIDO" || booking.payment.status === "LIBERADO") {
      await db.booking.update({
        where: { id: booking.id },
        data: { status: "AGENDADO", pagamentoExpiraEm: null },
      });
      await avisarNovaProfissional(booking.id);
    }
    return;
  }

  if (exigeDestinoDeRepasse() && !booking.professional?.repassePixChave) {
    // A fila já filtra quem não tem chave Pix; chegar aqui sem ela é defeito. Cobrar
    // assim mesmo deixaria a cliente paga e a profissional sem como receber.
    throw new Error(`Profissional sem chave Pix no agendamento ${bookingId}.`);
  }

  const expiraEm = new Date(Date.now() + HORAS_PARA_PAGAR * 3600_000);
  const cobranca = await payments.criarCobranca({
    bookingId: booking.id,
    valorCentavos: booking.valorTotal,
    metodo: booking.metodoPagamento,
    vencimento: expiraEm,
    descricao: `${LABEL_SERVICO[booking.tipoServico] ?? "Serviço"} em ${booking.address.cidade}`,
    pagador: {
      nome: booking.client.user.name ?? "Cliente",
      email: booking.client.user.email,
      documento: (booking.client.tipo === "PJ" ? booking.client.cnpj : booking.client.cpf) ?? undefined,
    },
    // Sem split de propósito: o valor inteiro entra na conta da plataforma e só sai
    // para a profissional depois que o serviço é concluído, por Pix na chave dela. É isso
    // que garante dinheiro em caixa para estornar a cliente quando o serviço não acontece
    // — com split, o Asaas credita a parte dela no ato do pagamento e não há como segurar.
  });

  await db.$transaction([
    db.payment.create({
      data: {
        bookingId: booking.id,
        provider: cobranca.provider,
        providerId: cobranca.providerId,
        metodo: booking.metodoPagamento,
        status: cobranca.status,
        valor: booking.valorTotal,
        pixCopiaCola: cobranca.pixCopiaCola ?? null,
        checkoutUrl: cobranca.checkoutUrl ?? null,
        pagoEm: cobranca.status === "PAGO_RETIDO" ? new Date() : null,
      },
    }),
    db.booking.update({
      where: { id: booking.id },
      data: {
        // Com o provider fake a cobrança já nasce paga e o serviço vai direto para
        // AGENDADO; com provider real quem muda esse status é o webhook.
        status: cobranca.status === "PAGO_RETIDO" ? "AGENDADO" : "AGUARDANDO_PAGAMENTO",
        pagamentoExpiraEm: cobranca.status === "PAGO_RETIDO" ? null : expiraEm,
        lembretePagamentoEm: null,
      },
    }),
  ]);

  if (cobranca.status === "PENDENTE") await avisarCobrancaACliente(booking.id, "NOVA");
}

/** Avisa quem ainda não pagou e está perto de perder o horário. Chamado pela rota de cron. */
export async function lembrarPagamentosVencendo(): Promise<number> {
  const agora = new Date();
  const perto = await db.booking.findMany({
    where: {
      status: "AGUARDANDO_PAGAMENTO",
      lembretePagamentoEm: null,
      pagamentoExpiraEm: { gt: agora, lte: new Date(agora.getTime() + HORAS_DO_LEMBRETE * 3600_000) },
    },
    select: { id: true },
    take: 100,
  });
  for (const b of perto) {
    // Marca antes de enviar: repetir o lembrete a cada rodada seria pior do que perder um.
    await db.booking.update({ where: { id: b.id }, data: { lembretePagamentoEm: agora } });
    await avisarCobrancaACliente(b.id, "LEMBRETE");
  }
  return perto.length;
}

/**
 * Confirma o pagamento do serviço.
 *
 * Dois caminhos, e a diferença é se a profissional já é conhecida:
 *  - fluxo normal (cobrança nasce no aceite): a profissional já aceitou e o serviço
 *    está em AGUARDANDO_PAGAMENTO. Pagar fecha o combinado — vira AGENDADO;
 *  - agendamento sem profissional: aí sim o pagamento é o gatilho da fila.
 *
 * Chamar a fila no primeiro caso ofereceria a outra pessoa um serviço já aceito e pago.
 *
 * Só sai de PENDENTE ou FALHOU. No cartão o Asaas confirma duas vezes: na aprovação e cerca de
 * 32 dias depois, quando o dinheiro entra. Sem o filtro, a segunda voltaria para "retido" um
 * pagamento que já foi repassado ou devolvido.
 */
export async function confirmarPagamentoDeServico(providerId: string): Promise<void> {
  const pagamento = await db.payment.findUnique({
    where: { providerId },
    select: { id: true, bookingId: true, booking: { select: { status: true, professionalId: true } } },
  });
  if (!pagamento) {
    console.warn(`[cobranca] cobrança desconhecida ${providerId}`);
    return;
  }

  const mudou = await db.payment.updateMany({
    where: { id: pagamento.id, status: { in: ["PENDENTE", "FALHOU"] } },
    data: { status: "PAGO_RETIDO", pagoEm: new Date() },
  });
  if (mudou.count === 0) return;

  if (pagamento.booking.professionalId) {
    if (pagamento.booking.status === "AGUARDANDO_PAGAMENTO") {
      await db.booking.update({
        where: { id: pagamento.bookingId },
        data: { status: "AGENDADO", pagamentoExpiraEm: null },
      });
      await avisarPagamentoConfirmado(pagamento.bookingId);
    }
    return;
  }

  try {
    const { atribuirProximaDaFila } = await import("@/lib/matching");
    await atribuirProximaDaFila(pagamento.bookingId);
  } catch (err) {
    // Matching é recuperável pelo admin (/admin/agendamentos reprocessa a fila); o
    // pagamento, não. Por isso ele não derruba a confirmação.
    console.error("[cobranca] matching falhou após confirmação", err);
  }
}

/**
 * Devolve à fila os agendamentos aceitos cuja cliente não pagou no prazo, ou cancela se a data
 * já passou.
 * Chamado pela rota de cron.
 */
export async function liberarAceitesNaoPagos(): Promise<number> {
  const vencidos = await db.booking.findMany({
    where: { status: "AGUARDANDO_PAGAMENTO", pagamentoExpiraEm: { lt: new Date() } },
    select: { id: true, data: true, inicioMin: true, professionalId: true, payment: { select: { id: true, providerId: true } } },
  });

  let liberados = 0;
  for (const b of vencidos) {
    // A cobrança some junto: deixá-la aberta permitiria pagar um horário que já voltou
    // para a fila e foi aceito por outra pessoa. É remoção, não estorno — ninguém pagou,
    // e `reembolsar` seria recusado pelo provedor, que só estorna cobrança recebida.
    if (b.payment?.providerId) {
      try {
        const situacao = await payments.consultarStatus(b.payment.providerId);
        if (situacao === "PAGO_RETIDO") {
          // Pagou no fim do prazo e o aviso do provedor ainda não chegou.
          await confirmarPagamentoDeServico(b.payment.providerId);
          continue;
        }
        if (situacao !== "REMOVIDA") await payments.cancelarCobranca(b.payment.providerId);
      } catch (err) {
        // Apagar o nosso registro com o link ainda vivo deixaria a cliente pagar uma cobrança
        // que ninguém reconhece. Fica como está e a próxima rodada tenta de novo.
        console.error("[cobranca] não consegui cancelar a cobrança vencida", b.id, err);
        continue;
      }
    }
    // Serviço que já teria começado não volta à fila: ficaria para sempre "sem profissional".
    const passou = instanteDoServico(b.data, b.inicioMin) <= new Date();
    await db.$transaction([
      db.payment.deleteMany({ where: { bookingId: b.id, status: { in: ["PENDENTE", "FALHOU"] } } }),
      db.booking.update({
        where: { id: b.id },
        data: passou
          ? {
              status: "CANCELADO",
              canceladoEm: new Date(),
              canceladoPor: "SISTEMA",
              motivoCancelamento: "A cliente não pagou no prazo",
              pagamentoExpiraEm: null,
            }
          : { status: "AGUARDANDO_PROFISSIONAL", professionalId: null, pagamentoExpiraEm: null },
      }),
    ]);
    liberados++;
    if (b.professionalId) await avisarServicoRetirado(b.id, b.professionalId, "a cliente não pagou no prazo");
    if (passou) {
      await avisarCancelamento(b.id, "nada foi cobrado, porque o prazo para pagar terminou");
      continue;
    }
    const { passarParaProxima } = await import("@/lib/matching/serie");
    await passarParaProxima(b.id).catch((err) =>
      console.error("[cobranca] refila após prazo vencido falhou", err),
    );
  }
  return liberados;
}

/**
 * Tira do provedor uma cobrança ainda não paga e apaga o nosso registro dela. Deixar o link vivo
 * permitiria pagar por um serviço que não existe mais.
 */
export async function removerCobrancaAberta(p: { id: string; providerId: string | null }): Promise<"REMOVIDA" | "PAGA" | "FALHOU"> {
  if (p.providerId) {
    try {
      const situacao = await payments.consultarStatus(p.providerId);
      if (situacao === "PAGO_RETIDO") {
        await confirmarPagamentoDeServico(p.providerId);
        return "PAGA";
      }
      if (situacao !== "REMOVIDA") await payments.cancelarCobranca(p.providerId);
    } catch (err) {
      console.error("[cobranca] não consegui remover a cobrança", p.id, err);
      return "FALHOU";
    }
  }
  const { count } = await db.payment.deleteMany({ where: { id: p.id, status: { in: ["PENDENTE", "FALHOU"] } } });
  return count > 0 ? "REMOVIDA" : "PAGA";
}
