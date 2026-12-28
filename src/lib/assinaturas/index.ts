import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { payments } from "@/lib/payments";
import { getSetting } from "@/lib/settings";
import { avisarRenovacao } from "@/lib/email/notificacoes";
import { PLANOS, RENOVACAO_DIAS, totalDoPlano } from "./planos";
import type { PaymentMethod, PlanoAssinatura } from "@/generated/prisma/enums";

export * from "./planos";

/**
 * A partir de quando a assinatura passa a ser exigida para receber ofertas.
 * Existe para a regra não entrar em vigor no deploy e derrubar quem já estava
 * trabalhando sem aviso. O admin muda a data na tabela Setting.
 */
export async function inicioDaCobranca(): Promise<Date> {
  const valor = await getSetting("ASSINATURA_COBRANCA_INICIO", "2099-01-01");
  const d = new Date(`${valor}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? new Date("2099-01-01T00:00:00.000Z") : d;
}

export async function cobrancaJaValendo(agora = new Date()): Promise<boolean> {
  return agora >= (await inicioDaCobranca());
}

/**
 * Em dia = existe período pago que ainda não terminou. Quem decide é `ativaAte`, não o
 * status: é o que o schema promete, e é o que impede um webhook de cobrança vencida de
 * derrubar quem pagou. Plano cancelado também usa o mês até o fim — `cancelarPlano`
 * deliberadamente não zera `ativaAte`.
 */
export function estaEmDia(
  assinatura: { ativaAte: Date | null } | null,
  agora = new Date(),
): boolean {
  return !!assinatura?.ativaAte && assinatura.ativaAte >= agora;
}

/** Situação da mensalidade como o admin vê. Segue `ativaAte`, a mesma regra da fila. */
export function situacaoDaAssinatura(
  assinatura: { status: string; ativaAte: Date | null } | null,
  exigir: boolean,
): { label: string; cor: "verde" | "amarelo" | "vermelho" | "neutro" } {
  if (!exigir) return { label: "Livre (sem cobrança)", cor: "neutro" };
  if (estaEmDia(assinatura)) return { label: "Em dia", cor: "verde" };
  if (!assinatura) return { label: "Sem assinatura", cor: "vermelho" };
  if (assinatura.status === "PENDENTE") return { label: "Pagamento pendente", cor: "amarelo" };
  if (assinatura.status === "CANCELADA") return { label: "Cancelada", cor: "vermelho" };
  return { label: "Atrasada", cor: "vermelho" };
}

export async function assinaturaDaProfissional(professionalId: string) {
  return db.assinatura.findUnique({ where: { professionalId } });
}

/**
 * Cria (ou retoma) a assinatura e manda criar a cobrança recorrente no provedor.
 * A assinatura nasce PENDENTE: quem a coloca em ATIVA é o webhook do pagamento.
 */
export async function contratarPlano(
  professionalId: string,
  plano: PlanoAssinatura,
  metodo: PaymentMethod,
  aVista = false,
): Promise<{ checkoutUrl?: string; pixCopiaCola?: string }> {
  const perfil = await db.professionalProfile.findUnique({
    where: { id: professionalId },
    select: { id: true, cpf: true, user: { select: { name: true, email: true } } },
  });
  if (!perfil) throw new Error("Perfil não encontrado.");

  const config = PLANOS[plano];
  // À vista só existe no plano anual: o mensal já é uma cobrança por mês.
  const parcelas = config.parcelas && aVista ? 1 : config.parcelas;
  const valorCentavos = parcelas === 1 ? totalDoPlano(config) : config.valorCentavos;
  const primeiroVencimento = new Date();
  const anterior = await db.assinatura.findUnique({
    where: { professionalId },
    select: { plano: true, providerId: true },
  });

  const assinatura = await db.assinatura.upsert({
    where: { professionalId },
    create: {
      professionalId,
      plano,
      metodo,
      valorCentavos,
      status: "PENDENTE",
    },
    // O plano só troca depois que a cobrança nova existe: se o provedor falhar, o atual segue.
    update: {},
  });

  const descricao = `Prime Diárias — plano ${config.nome}`;
  const pagador = {
    nome: perfil.user.name ?? "Profissional",
    email: perfil.user.email,
    documento: perfil.cpf ?? undefined,
  };
  const criada = parcelas
    ? await payments.criarParcelamento({
        assinaturaId: assinatura.id,
        valorParcelaCentavos: valorCentavos,
        parcelas,
        descricao,
        pagador,
        vencimento: primeiroVencimento,
      })
    : await payments.criarAssinatura({
        assinaturaId: assinatura.id,
        valorCentavos,
        metodo,
        descricao,
        pagador,
        primeiroVencimento,
      });

  await db.assinatura.update({
    where: { id: assinatura.id },
    data: {
      plano,
      metodo,
      valorCentavos,
      status: "PENDENTE",
      canceladaEm: null,
      provider: criada.provider,
      providerId: criada.providerId,
      checkoutUrl: criada.checkoutUrl ?? null,
      pixCopiaCola: criada.pixCopiaCola ?? null,
      proximaCobranca: criada.proximaCobranca ?? primeiroVencimento,
    },
  });

  // Trocar de plano não pode deixar o anterior cobrando: no cartão ela pagaria os dois.
  if (anterior?.providerId) await encerrarNoProvedor(anterior.plano, anterior.providerId);

  return { checkoutUrl: criada.checkoutUrl, pixCopiaCola: criada.pixCopiaCola };
}

async function encerrarNoProvedor(plano: PlanoAssinatura, providerId: string): Promise<void> {
  try {
    // Parcelamento já pago o Asaas não remove, e está certo: o ano foi comprado inteiro.
    if (PLANOS[plano].parcelas) await payments.cancelarParcelamento(providerId);
    else await payments.cancelarAssinatura(providerId);
  } catch (err) {
    console.error("[assinatura] provedor recusou o cancelamento", err);
  }
}

/**
 * Troca Pix por cartão (ou o contrário) no plano mensal, mantendo a assinatura e a fatura em
 * aberto. Contratar de novo só para isso geraria mais uma cobrança com vencimento hoje.
 */
export async function trocarMetodoDaMensalidade(professionalId: string, metodo: PaymentMethod): Promise<void> {
  const a = await db.assinatura.findUnique({ where: { professionalId } });
  if (!a?.providerId || a.plano !== "MENSAL" || a.status === "CANCELADA") {
    throw new Error("Não há mensalidade ativa para trocar.");
  }
  const agora = new Date();
  await payments.trocarMetodoAssinatura(a.providerId, metodo);
  const fatura = await payments.faturaAberta(a.providerId, a.ativaAte && a.ativaAte > agora ? a.ativaAte : agora);
  // A documentação do Asaas não garante que a troca alcance a fatura já emitida.
  const forma = fatura
    ? await payments.trocarMetodo({
        providerId: fatura.providerId,
        metodo,
        valorCentavos: fatura.valorCentavos,
        vencimento: fatura.vencimento > agora ? fatura.vencimento : agora,
      })
    : null;
  await db.assinatura.updateMany({
    // `ativaAte` no filtro: se o pagamento entrou no meio, esta fatura já era.
    where: { id: a.id, providerId: a.providerId, ativaAte: a.ativaAte },
    data: { metodo, checkoutUrl: forma?.checkoutUrl ?? null, pixCopiaCola: forma?.pixCopiaCola ?? null },
  });
}

export async function cancelarPlano(professionalId: string): Promise<void> {
  const a = await db.assinatura.findUnique({ where: { professionalId } });
  if (!a) return;
  if (a.providerId) await encerrarNoProvedor(a.plano, a.providerId);
  // `ativaAte` não é zerado: quem já pagou o mês usa até o fim do período.
  await db.assinatura.update({
    where: { id: a.id },
    data: { status: "CANCELADA", canceladaEm: new Date(), proximaCobranca: null, checkoutUrl: null, pixCopiaCola: null },
  });
}

/**
 * Chamado pelo webhook quando uma cobrança da assinatura é confirmada. No plano parcelado o
 * cartão autoriza o ano inteiro de uma vez, então a primeira parcela confirmada libera os 12
 * meses e as outras só ficam registradas.
 */
export async function registrarMensalidadePaga(
  assinaturaProviderId: string,
  cobrancaProviderId: string,
  valorCentavos: number,
  parcelado = false,
): Promise<void> {
  const a = await db.assinatura.findUnique({ where: { providerId: assinaturaProviderId } });
  if (!a) {
    console.warn(`[assinatura] cobrança de assinatura desconhecida ${assinaturaProviderId}`);
    return;
  }

  // Segunda trava, além da do webhook: estender o plano não é idempotente por
  // natureza — rodar duas vezes daria dois meses por um pagamento. A trava de
  // `webhook_eventos` já barra o reenvio, mas ela depende de o provedor repetir o
  // mesmo id do evento, e isso é promessa dele, não nossa.
  const jaRegistrada = await db.assinaturaCobranca.findUnique({
    where: { providerId: cobrancaProviderId },
    select: { status: true },
  });
  if (jaRegistrada?.status === "PAGO_RETIDO") return;

  // Soma um mês a partir do que for maior: hoje ou o fim do período já pago. Assim
  // pagar adiantado estende em vez de encurtar.
  const base = a.ativaAte && a.ativaAte > new Date() ? a.ativaAte : new Date();
  const ativaAte = new Date(base);
  ativaAte.setUTCMonth(ativaAte.getUTCMonth() + (parcelado ? (PLANOS[a.plano].parcelas ?? 1) : 1));

  const registrarCobranca = () =>
    db.assinaturaCobranca.upsert({
      where: { providerId: cobrancaProviderId },
      create: {
        assinaturaId: a.id,
        providerId: cobrancaProviderId,
        valor: valorCentavos,
        status: "PAGO_RETIDO",
        vencimento: new Date(),
        pagoEm: new Date(),
      },
      update: { status: "PAGO_RETIDO", pagoEm: new Date() },
    });

  if (parcelado) {
    // As 12 confirmações chegam quase juntas; a unique de `webhook_eventos` deixa só uma
    // liberar o ano. `skipDuplicates` porque erro aqui faria o Asaas reenviar e, insistindo,
    // pausar a fila de webhooks.
    await db.$transaction(async (tx) => {
      const { count } = await tx.webhookEvento.createMany({
        data: { provider: a.provider, eventoId: `parcelamento:${assinaturaProviderId}`, tipo: "PLANO_LIBERADO" },
        skipDuplicates: true,
      });
      if (count === 0) return;
      await tx.assinatura.update({
        where: { id: a.id },
        data: { status: "ATIVA", ativaAte, proximaCobranca: null, checkoutUrl: null, pixCopiaCola: null },
      });
    });
    await registrarCobranca();
    return;
  }

  await db.$transaction([
    db.assinatura.update({
      where: { id: a.id },
      // A fatura guardada acabou de ser paga; a do mês seguinte entra em `renovarFaturas`.
      data: { status: "ATIVA", ativaAte, proximaCobranca: ativaAte, checkoutUrl: null, pixCopiaCola: null },
    }),
    registrarCobranca(),
  ]);
}

/**
 * Chamado pelo webhook quando uma cobrança da mensalidade vence sem pagamento.
 *
 * Cobrança vencida **não** é assinatura atrasada. O Asaas emite a cobrança do ciclo
 * seguinte com antecedência e manda `PAYMENT_OVERDUE` dela assim que passa o vencimento,
 * enquanto o mês corrente já está pago. Marcar `ATRASADA` ali tirava da fila de ofertas e
 * escrevia "Sem acesso" na tela de quem estava em dia — aconteceu com as duas
 * profissionais em 30/11/2026, com acesso pago até 26/12 e 28/12.
 *
 * Então o status só cai quando o período pago termina, e quem faz essa virada é
 * `sincronizarStatusDasAssinaturas`, no cron.
 */
export async function registrarMensalidadeAtrasada(assinaturaProviderId: string): Promise<void> {
  const a = await db.assinatura.findUnique({ where: { providerId: assinaturaProviderId } });
  if (!a || a.status === "CANCELADA") return;
  if (a.ativaAte && a.ativaAte > new Date()) {
    console.warn(
      `[assinatura] cobrança vencida em ${a.id}, mas o acesso está pago até ${a.ativaAte.toISOString()} — status mantido`,
    );
    return;
  }
  await db.assinatura.update({ where: { id: a.id }, data: { status: "ATRASADA" } });
}

/**
 * Põe o status de acordo com o período pago, nas duas direções: período terminado vira
 * `ATRASADA`, e `ATRASADA` com mês ainda pago volta para `ATIVA`.
 *
 * Existe porque uma cobrança vencida não derruba mais quem tem mês pago: sem esta
 * varredura a assinatura ficaria `ATIVA` para sempre depois de vencer. A direção
 * contrária conserta o status que o webhook já estragou. `CANCELADA` e `PENDENTE` não
 * são tocadas — a primeira é decisão da profissional, a segunda nunca foi paga.
 */
export async function sincronizarStatusDasAssinaturas(
  agora = new Date(),
): Promise<{ vencidas: number; reativadas: number }> {
  const vencidas = await db.assinatura.updateMany({
    where: { status: "ATIVA", ativaAte: { lt: agora } },
    data: { status: "ATRASADA" },
  });
  const reativadas = await db.assinatura.updateMany({
    where: { status: "ATRASADA", ativaAte: { gte: agora } },
    data: { status: "ATIVA" },
  });
  return { vencidas: vencidas.count, reativadas: reativadas.count };
}

/**
 * Traz do provedor a fatura do próximo mês e avisa a profissional: quando ela aparece, na
 * véspera do fim do acesso e quando ele termina. O Asaas emite a fatura sozinho, mas as
 * notificações dele estão desligadas e a tela guardava só a do primeiro mês, já paga — ela
 * perderia o acesso sem ter onde pagar. Confere cada assinatura no máximo de hora em hora.
 */
export async function renovarFaturas(agora = new Date()): Promise<number> {
  const lista = await db.assinatura.findMany({
    where: {
      plano: "MENSAL",
      status: { in: ["ATIVA", "ATRASADA"] },
      provider: payments.nome,
      providerId: { not: null },
      ativaAte: { lt: new Date(agora.getTime() + RENOVACAO_DIAS * 86_400_000) },
      atualizadoEm: { lt: new Date(agora.getTime() - 3600_000) },
    },
    select: { id: true, providerId: true, ativaAte: true },
    orderBy: { atualizadoEm: "asc" },
    take: 20,
  });

  let abertas = 0;
  for (const a of lista) {
    if (!a.providerId || !a.ativaAte) continue;
    try {
      const fatura = await payments.faturaAberta(a.providerId, a.ativaAte > agora ? a.ativaAte : agora);
      // `ativaAte` no filtro: se o pagamento entrou durante a consulta, esta fatura já era.
      const { count } = await db.assinatura.updateMany({
        where: { id: a.id, providerId: a.providerId, ativaAte: a.ativaAte, status: { in: ["ATIVA", "ATRASADA"] } },
        data: {
          checkoutUrl: fatura?.checkoutUrl ?? null,
          pixCopiaCola: fatura?.pixCopiaCola ?? null,
          ...(fatura && { proximaCobranca: fatura.vencimento }),
        },
      });
      if (!fatura || count === 0) continue;
      abertas++;

      const falta = a.ativaAte.getTime() - agora.getTime();
      const momento = falta <= 0 ? "ENCERRADO" : falta <= 86_400_000 ? "VESPERA" : "NOVA";
      // Marcado pelo período, não pela fatura: quem fica meses sem pagar não recebe tudo de novo.
      const { count: inedito } = await db.webhookEvento.createMany({
        data: { provider: payments.nome, eventoId: `renovacao:${a.id}:${a.ativaAte.toISOString()}:${momento}`, tipo: "AVISO_RENOVACAO" },
        skipDuplicates: true,
      });
      if (inedito) await avisarRenovacao(a.id, momento);
    } catch (err) {
      console.error("[assinatura] não consegui trazer a fatura de", a.id, err);
    }
  }
  return abertas;
}

/**
 * Com provedor real, a profissional precisa da **chave Pix** antes de trabalhar: é o
 * único destino de repasse, e sem ela o serviço seria feito sem ter como pagar. A
 * carteira Asaas não vale mais como alternativa — a plataforma não abre subconta.
 * Com provider fake não se aplica.
 */
export function exigeDestinoDeRepasse(): boolean {
  return env.PAYMENT_PROVIDER === "asaas";
}
