import "server-only";
import { db } from "@/lib/db";
import { payments } from "@/lib/payments";
import { exigeDestinoDeRepasse } from "@/lib/assinaturas";
import { LABEL_SERVICO } from "@/lib/bookings/display";

/** Horas que a cliente tem para pagar depois que a profissional aceita. */
export const HORAS_PARA_PAGAR = 12;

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
    }
    return;
  }

  if (exigeDestinoDeRepasse() && !booking.professional?.repassePixChave) {
    // A fila já filtra quem não tem chave Pix; chegar aqui sem ela é defeito. Cobrar
    // assim mesmo deixaria a cliente paga e a profissional sem como receber.
    throw new Error(`Profissional sem chave Pix no agendamento ${bookingId}.`);
  }

  const cobranca = await payments.criarCobranca({
    bookingId: booking.id,
    valorCentavos: booking.valorTotal,
    metodo: "PIX",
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

  const expiraEm = new Date(Date.now() + HORAS_PARA_PAGAR * 3600_000);

  await db.$transaction([
    db.payment.create({
      data: {
        bookingId: booking.id,
        provider: cobranca.provider,
        providerId: cobranca.providerId,
        metodo: "PIX",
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
      },
    }),
  ]);
}

/**
 * Devolve à fila os agendamentos aceitos cuja cliente não pagou no prazo.
 * Chamado pela rota de cron.
 */
export async function liberarAceitesNaoPagos(): Promise<number> {
  const vencidos = await db.booking.findMany({
    where: { status: "AGUARDANDO_PAGAMENTO", pagamentoExpiraEm: { lt: new Date() } },
    select: { id: true, payment: { select: { id: true, providerId: true } } },
  });

  for (const b of vencidos) {
    // A cobrança some junto: deixá-la aberta permitiria pagar um horário que já voltou
    // para a fila e foi aceito por outra pessoa. É remoção, não estorno — ninguém pagou,
    // e `reembolsar` seria recusado pelo provedor, que só estorna cobrança recebida.
    if (b.payment?.providerId) {
      try {
        await payments.cancelarCobranca(b.payment.providerId);
      } catch (err) {
        console.error("[cobranca] não consegui cancelar a cobrança vencida", err);
      }
    }
    await db.$transaction([
      db.payment.deleteMany({ where: { bookingId: b.id, status: "PENDENTE" } }),
      db.booking.update({
        where: { id: b.id },
        data: {
          status: "AGUARDANDO_PROFISSIONAL",
          professionalId: null,
          pagamentoExpiraEm: null,
        },
      }),
    ]);
    const { atribuirProximaDaFila } = await import("@/lib/matching");
    await atribuirProximaDaFila(b.id).catch((err) =>
      console.error("[cobranca] refila após prazo vencido falhou", err),
    );
  }
  return vencidos.length;
}
