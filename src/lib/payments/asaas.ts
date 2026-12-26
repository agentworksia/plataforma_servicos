import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import type {
  AssinaturaCriada,
  AssinaturaInput,
  CobrancaCriada,
  CriarCobrancaInput,
  FaturaAberta,
  FormaTrocada,
  LiberarRepasseInput,
  ParcelamentoInput,
  PaymentProvider,
  RepasseResultado,
  StatusCobranca,
  TrocarMetodoInput,
  WebhookEvento,
} from "./types";

const BASES = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
} as const;

/** Centavos -> o número decimal em reais que a API do Asaas espera. */
function reais(centavos: number): number {
  return Number((centavos / 100).toFixed(2));
}

/**
 * Dia do calendário em Brasília, não em UTC. Vencimento é data civil: depois das 21 h
 * o `toISOString()` já devolve o dia seguinte, e a cobrança nasceria vencendo um dia
 * além do combinado. Data de nascimento continua com `dataAsaas`, porque lá o valor
 * guardado já é uma data, não um instante.
 */
function diaNoBrasil(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function digitos(v: string): string {
  return v.replace(/\D/g, "");
}

/**
 * Traduz a chave Pix do cadastro para o par que o Asaas espera. Os nomes dos tipos não
 * batem: o cadastro guarda TELEFONE e ALEATORIA, e o Asaas chama PHONE e EVP.
 */
function chavePixAsaas(tipo: string, chave: string): { pixAddressKey: string; pixAddressKeyType: string } | null {
  const limpa = chave.trim();
  switch (tipo) {
    case "CPF":
      return { pixAddressKey: digitos(limpa), pixAddressKeyType: "CPF" };
    case "CNPJ":
      return { pixAddressKey: digitos(limpa), pixAddressKeyType: "CNPJ" };
    // Telefone vai só com dígitos, DDD incluído — com máscara o Asaas recusa a chave.
    case "TELEFONE":
      return { pixAddressKey: digitos(limpa), pixAddressKeyType: "PHONE" };
    case "EMAIL":
      return { pixAddressKey: limpa.toLowerCase(), pixAddressKeyType: "EMAIL" };
    case "ALEATORIA":
      return { pixAddressKey: limpa, pixAddressKeyType: "EVP" };
    default:
      return null;
  }
}

/**
 * O Pix sai da nossa conta na hora, mas a liquidação é do banco: a resposta pode voltar
 * em processamento e virar DONE depois. Chamar isso de pago cedo mentiria para a
 * profissional na tela de ganhos.
 */
function statusDaTransferencia(status: unknown): "PAGO" | "LIBERADO" | "FALHOU" {
  switch (String(status)) {
    case "DONE":
      return "PAGO";
    case "FAILED":
    case "CANCELLED":
      return "FALHOU";
    default:
      return "LIBERADO";
  }
}

type Resposta = Record<string, unknown>;

/**
 * Provider do Asaas.
 *
 * Modelo de dinheiro: a cobrança nasce na conta da plataforma e o valor inteiro fica lá
 * até o serviço ser concluído. A parte da profissional sai depois, por **transferência Pix
 * na chave pessoal dela** — nunca para carteira Asaas, nunca por split. Split liquidava
 * junto com o pagamento e não deixava caixa para estornar serviço não feito; carteira
 * Asaas deixava o dinheiro preso numa conta que ela só abre depois de ativar e aprovar
 * cadastro com documento e selfie.
 *
 * A plataforma também **não abre subconta** para a profissional. O Asaas cobra por conta
 * criada, e desde que o repasse sai por Pix a subconta não tem uso nenhum no fluxo.
 */
export class AsaasPaymentProvider implements PaymentProvider {
  readonly nome = "asaas";
  private readonly base: string;
  private readonly chave: string;

  constructor() {
    if (!env.ASAAS_API_KEY) {
      throw new Error("PAYMENT_PROVIDER=asaas exige ASAAS_API_KEY. Configure antes de subir.");
    }
    this.base = BASES[env.ASAAS_AMBIENTE];
    this.chave = env.ASAAS_API_KEY;
  }

  private async chamar(caminho: string, init?: RequestInit): Promise<Resposta> {
    const resposta = await fetch(`${this.base}${caminho}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        access_token: this.chave,
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });

    const texto = await resposta.text();
    const corpo: Resposta = texto ? JSON.parse(texto) : {};

    if (!resposta.ok) {
      // A mensagem do Asaas vem em errors[].description. Ela entra no log, nunca na tela
      // do cliente: pode citar dado de outra pessoa ou detalhe de conta.
      const erros = Array.isArray(corpo.errors)
        ? (corpo.errors as Array<{ description?: string }>).map((e) => e.description).join("; ")
        : resposta.statusText;
      throw new Error(`Asaas ${resposta.status} em ${caminho}: ${erros}`);
    }
    return corpo;
  }

  /** O Asaas cobra por cliente cadastrado; reaproveita pelo CPF/e-mail quando já existe. */
  private async acharOuCriarCliente(p: { nome: string; email: string; documento?: string }): Promise<string> {
    if (p.documento) {
      const busca = await this.chamar(`/customers?cpfCnpj=${encodeURIComponent(digitos(p.documento))}&limit=1`);
      const lista = (busca.data as Array<{ id: string }> | undefined) ?? [];
      if (lista[0]?.id) return lista[0].id;
    }
    const criado = await this.chamar("/customers", {
      method: "POST",
      body: JSON.stringify({
        name: p.nome,
        email: p.email,
        cpfCnpj: p.documento ? digitos(p.documento) : undefined,
        notificationDisabled: true,
      }),
    });
    return String(criado.id);
  }

  async criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada> {
    const customer = await this.acharOuCriarCliente(input.pagador);
    const corpo: Record<string, unknown> = {
      customer,
      billingType: input.metodo === "PIX" ? "PIX" : "CREDIT_CARD",
      value: reais(input.valorCentavos),
      dueDate: diaNoBrasil(input.vencimento),
      description: input.descricao,
      // Amarra a cobrança ao agendamento: é por aqui que o webhook reencontra o Booking
      // mesmo se o nosso registro de Payment tiver falhado.
      externalReference: input.bookingId,
    };

    // Sem split, de propósito: a plataforma retém o valor inteiro e paga a profissional
    // por transferência Pix depois da conclusão — ver liberarRepasse.
    const cobranca = await this.chamar("/payments", { method: "POST", body: JSON.stringify(corpo) });
    const providerId = String(cobranca.id);

    // Pix: o QR vem num endpoint separado. Cartão: o cliente paga na página hospedada do
    // Asaas (invoiceUrl) — nenhum dado de cartão passa por este servidor, e é isso que
    // mantém a plataforma no escopo mais leve de PCI (SAQ-A).
    let pixCopiaCola: string | undefined;
    if (input.metodo === "PIX") {
      try {
        const qr = await this.chamar(`/payments/${providerId}/pixQrCode`);
        pixCopiaCola = typeof qr.payload === "string" ? qr.payload : undefined;
      } catch (err) {
        console.error("[asaas] Pix criado mas QR não veio", err);
      }
    }

    return {
      provider: this.nome,
      providerId,
      // Nunca "PAGO_RETIDO" aqui: quem confirma pagamento é o webhook, não a resposta
      // da criação. Confiar nesta resposta libera serviço sem dinheiro ter entrado.
      status: "PENDENTE",
      pixCopiaCola,
      checkoutUrl: typeof cobranca.invoiceUrl === "string" ? cobranca.invoiceUrl : undefined,
    };
  }

  async consultarStatus(providerId: string): Promise<StatusCobranca> {
    const c = await this.chamar(`/payments/${providerId}`);
    return traduzirCobranca(c);
  }

  async reembolsar(providerId: string): Promise<"REEMBOLSADO" | "REEMBOLSO_PROCESSANDO"> {
    const c = await this.chamar(`/payments/${providerId}/refund`, { method: "POST", body: "{}" });
    // Aceitar o pedido não é devolver: o Pix pode sair depois, e ainda ser cancelado.
    return traduzirCobranca(c) === "REEMBOLSADO" ? "REEMBOLSADO" : "REEMBOLSO_PROCESSANDO";
  }

  /**
   * Remove a cobrança no Asaas. Só vale para cobrança pendente ou vencida, e é o oposto
   * de estorno: não devolve dinheiro nenhum, apenas impede que ela continue pagável.
   *
   * Existe porque `/refund` recusa cobrança não paga. O prazo de pagamento vencia, o cron
   * chamava `reembolsar`, o Asaas recusava e o `catch` engolia — o link seguia vivo. Quem
   * pagasse por ele mandava dinheiro para uma cobrança que o nosso banco já tinha apagado:
   * o webhook não achava o `Payment`, só logava "cobrança desconhecida", e a cliente ficava
   * paga com o serviço ainda esperando pagamento.
   */
  async cancelarCobranca(providerId: string): Promise<void> {
    await this.chamar(`/payments/${providerId}`, { method: "DELETE" });
  }

  async trocarMetodo(input: TrocarMetodoInput): Promise<FormaTrocada> {
    const c = await this.chamar(`/payments/${input.providerId}`, {
      method: "PUT",
      body: JSON.stringify({
        billingType: input.metodo === "PIX" ? "PIX" : "CREDIT_CARD",
        value: reais(input.valorCentavos),
        dueDate: diaNoBrasil(input.vencimento),
      }),
    });
    let pixCopiaCola: string | undefined;
    if (input.metodo === "PIX") {
      try {
        const qr = await this.chamar(`/payments/${input.providerId}/pixQrCode`);
        pixCopiaCola = typeof qr.payload === "string" ? qr.payload : undefined;
      } catch (err) {
        console.error("[asaas] cobrança trocada para Pix mas QR não veio", err);
      }
    }
    return { checkoutUrl: typeof c.invoiceUrl === "string" ? c.invoiceUrl : undefined, pixCopiaCola };
  }

  async liberarRepasse(input: LiberarRepasseInput): Promise<RepasseResultado> {
    // Transferência de verdade: o dinheiro estava na conta da plataforma desde que a
    // cliente pagou, e é aqui — depois da conclusão — que ele vai para a profissional.
    //
    // Só Pix na chave pessoal dela. Não existe caminho para carteira Asaas: lá o valor
    // ficaria parado até ela ativar a conta e aprovar cadastro com documento e selfie no
    // Asaas, duas etapas fora da plataforma. O cadastro exige a chave, então ela sempre tem.
    const pix = chavePixAsaas(input.tipoChavePix, input.chavePix);
    if (!pix) {
      throw new Error(`Tipo de chave Pix não reconhecido: ${input.tipoChavePix}`);
    }

    const t = await this.chamar("/transfers", {
      method: "POST",
      body: JSON.stringify({
        value: reais(input.valorCentavos),
        ...pix,
        description: "Repasse de serviço concluído",
        externalReference: input.payoutId,
      }),
    });

    const status = statusDaTransferencia(t.status);
    if (status === "FALHOU") {
      throw new Error(`Asaas recusou a transferência: ${String(t.failReason ?? t.status ?? "sem motivo")}`);
    }
    return { provider: this.nome, providerId: String(t.id), status };
  }

  async consultarRepasse(providerId: string): Promise<"PAGO" | "PENDENTE" | "FALHOU"> {
    const t = await this.chamar(`/transfers/${providerId}`, { method: "GET" });
    const s = statusDaTransferencia(t.status);
    return s === "LIBERADO" ? "PENDENTE" : s;
  }

  async criarAssinatura(input: AssinaturaInput): Promise<AssinaturaCriada> {
    const customer = await this.acharOuCriarCliente(input.pagador);
    const assinatura = await this.chamar("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        customer,
        billingType: input.metodo === "PIX" ? "PIX" : "CREDIT_CARD",
        value: reais(input.valorCentavos),
        nextDueDate: diaNoBrasil(input.primeiroVencimento),
        cycle: "MONTHLY",
        description: input.descricao,
        externalReference: input.assinaturaId,
      }),
    });

    const providerId = String(assinatura.id);
    // A primeira cobrança já nasce junto; é dela que sai o QR ou o link de cartão.
    let pixCopiaCola: string | undefined;
    let checkoutUrl: string | undefined;
    try {
      const cobrancas = await this.chamar(`/subscriptions/${providerId}/payments?limit=1`);
      const primeira = ((cobrancas.data as Array<Resposta> | undefined) ?? [])[0];
      if (primeira) {
        checkoutUrl = typeof primeira.invoiceUrl === "string" ? primeira.invoiceUrl : undefined;
        if (input.metodo === "PIX") {
          const qr = await this.chamar(`/payments/${String(primeira.id)}/pixQrCode`);
          pixCopiaCola = typeof qr.payload === "string" ? qr.payload : undefined;
        }
      }
    } catch (err) {
      console.error("[asaas] assinatura criada mas a primeira cobrança não veio", err);
    }

    return {
      provider: this.nome,
      providerId,
      checkoutUrl,
      pixCopiaCola,
      proximaCobranca: input.primeiroVencimento,
    };
  }

  async cancelarAssinatura(providerId: string): Promise<void> {
    await this.chamar(`/subscriptions/${providerId}`, { method: "DELETE" });
  }

  async trocarMetodoAssinatura(providerId: string, metodo: "PIX" | "CARTAO"): Promise<void> {
    await this.chamar(`/subscriptions/${providerId}`, {
      method: "PUT",
      body: JSON.stringify({
        billingType: metodo === "PIX" ? "PIX" : "CREDIT_CARD",
        updatePendingPayments: true,
      }),
    });
  }

  async faturaAberta(assinaturaProviderId: string, perto: Date): Promise<FaturaAberta | null> {
    const lista = await this.chamar(`/subscriptions/${assinaturaProviderId}/payments?limit=100`);
    const distancia = (c: Resposta) => Math.abs(new Date(`${String(c.dueDate)}T12:00:00Z`).getTime() - perto.getTime());
    const aberta = ((lista.data as Resposta[] | undefined) ?? [])
      .filter((c) => c.deleted !== true && ["PENDING", "OVERDUE"].includes(String(c.status)))
      .sort((a, b) => distancia(a) - distancia(b))[0];
    if (!aberta) return null;

    const providerId = String(aberta.id);
    let pixCopiaCola: string | undefined;
    if (aberta.billingType === "PIX") {
      try {
        const qr = await this.chamar(`/payments/${providerId}/pixQrCode`);
        pixCopiaCola = typeof qr.payload === "string" ? qr.payload : undefined;
      } catch (err) {
        console.error("[asaas] fatura da mensalidade sem QR do Pix", err);
      }
    }
    return {
      providerId,
      valorCentavos: Math.round(Number(aberta.value) * 100),
      vencimento: new Date(`${String(aberta.dueDate)}T12:00:00Z`),
      checkoutUrl: typeof aberta.invoiceUrl === "string" ? aberta.invoiceUrl : undefined,
      pixCopiaCola,
    };
  }

  /**
   * Plano anual: uma compra só, em 12 vezes ou à vista no cartão, paga na fatura do Asaas. Não é
   * assinatura de propósito — a documentação só garante cobrança automática mensal quando o
   * cartão é enviado pela API, e aqui o cartão nunca passa por este servidor.
   */
  async criarParcelamento(input: ParcelamentoInput): Promise<AssinaturaCriada> {
    const customer = await this.acharOuCriarCliente(input.pagador);
    const primeira = await this.chamar("/payments", {
      method: "POST",
      body: JSON.stringify({
        customer,
        billingType: "CREDIT_CARD",
        ...(input.parcelas > 1
          ? { installmentCount: input.parcelas, installmentValue: reais(input.valorParcelaCentavos) }
          : { value: reais(input.valorParcelaCentavos) }),
        dueDate: diaNoBrasil(input.vencimento),
        description: input.descricao,
        externalReference: input.assinaturaId,
      }),
    });
    // À vista não existe parcelamento: o identificador é o da própria cobrança.
    const providerId = input.parcelas > 1 ? primeira.installment : primeira.id;
    if (typeof providerId !== "string") throw new Error("Asaas não devolveu o parcelamento.");
    return {
      provider: this.nome,
      providerId,
      checkoutUrl: typeof primeira.invoiceUrl === "string" ? primeira.invoiceUrl : undefined,
    };
  }

  async cancelarParcelamento(providerId: string): Promise<void> {
    if (providerId.startsWith("pay_")) return this.cancelarCobranca(providerId);
    await this.chamar(`/installments/${providerId}`, { method: "DELETE" });
  }

  async interpretarWebhook(req: Request): Promise<WebhookEvento> {
    const esperado = env.ASAAS_WEBHOOK_TOKEN;
    // Falha fechada: sem token configurado o endpoint recusa tudo. O contrário deixaria
    // qualquer pessoa confirmar pagamento com um curl. O tamanho mínimo é conferido aqui
    // porque o env deixou de reprovar — um token curto é erro de configuração, não de quem chamou.
    if (!esperado || esperado.length < 32) {
      throw new Error("ASAAS_WEBHOOK_TOKEN ausente ou com menos de 32 caracteres; webhook recusado.");
    }

    const recebido = req.headers.get("asaas-access-token") ?? "";
    if (!tokensIguais(recebido, esperado)) throw new Error("Token de webhook inválido.");

    const corpo = (await req.json()) as {
      id?: string;
      event?: string;
      additionalInfo?: { denialReason?: string };
      payment?: {
        id?: string;
        subscription?: string | null;
        installment?: string | null;
        value?: number;
        refunds?: Array<{ value?: number }> | null;
      };
    };

    const eventoId = corpo.id;
    const evento = corpo.event;
    const cobranca = corpo.payment;
    if (!eventoId || !evento || !cobranca?.id) return { tipo: "IGNORADO" };

    const providerId = cobranca.id;
    // Só o plano anual é parcelado; cobrança de serviço nunca tem `installment`.
    const assinaturaProviderId = cobranca.subscription ?? cobranca.installment ?? undefined;

    switch (evento) {
      case "PAYMENT_CONFIRMED":
      case "PAYMENT_RECEIVED":
        return {
          tipo: "PAGAMENTO_CONFIRMADO",
          eventoId,
          providerId,
          assinaturaProviderId,
          parcelado: !cobranca.subscription && !!cobranca.installment,
        };
      case "PAYMENT_OVERDUE":
        return { tipo: "PAGAMENTO_FALHOU", eventoId, providerId, assinaturaProviderId, vencida: true };
      case "PAYMENT_REFUND_DENIED":
        return {
          tipo: "REEMBOLSO_NEGADO",
          eventoId,
          providerId,
          motivo: corpo.additionalInfo?.denialReason ?? "O Asaas negou a devolução.",
        };
      case "PAYMENT_DELETED":
      case "PAYMENT_CHARGEBACK_REQUESTED":
        return { tipo: "PAGAMENTO_FALHOU", eventoId, providerId, assinaturaProviderId };
      // O Asaas manda um evento próprio para estorno parcial. Sem ele aqui, um
      // reembolso parcial passaria batido e o pagamento ficaria marcado como pago.
      case "PAYMENT_REFUNDED":
      case "PAYMENT_PARTIALLY_REFUNDED": {
        const valor = cobranca.refunds?.[0]?.value ?? cobranca.value ?? 0;
        return { tipo: "REEMBOLSO_CONFIRMADO", eventoId, providerId, valorCentavos: Math.round(valor * 100) };
      }
      default:
        return { tipo: "IGNORADO" };
    }
  }
}

function tokensIguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  // timingSafeEqual exige o mesmo tamanho; comparar o tamanho antes já vaza só o tamanho,
  // que não é segredo útil.
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/**
 * O status da cobrança sozinho não conta o estorno pendente: um Pix com devolução em
 * processamento pode seguir RECEIVED. Só `refunds[].status = DONE` é dinheiro devolvido.
 */
function traduzirCobranca(c: Resposta): StatusCobranca {
  if (c.deleted === true) return "REMOVIDA";
  const status = traduzirStatus(String(c.status));
  if (status === "REEMBOLSADO") return status;
  const estornos = Array.isArray(c.refunds) ? (c.refunds as Array<{ status?: string; value?: number }>) : [];
  if (estornos.some((e) => e.status && e.status !== "DONE" && e.status !== "CANCELLED")) return "REEMBOLSO_PROCESSANDO";
  const devolvido = estornos.filter((e) => e.status === "DONE").reduce((s, e) => s + (e.value ?? 0), 0);
  if (devolvido > 0) return devolvido >= Number(c.value) ? "REEMBOLSADO" : "PARCIALMENTE_REEMBOLSADO";
  return status;
}

function traduzirStatus(s: string): StatusCobranca {
  switch (s) {
    case "CONFIRMED":
    case "RECEIVED":
    case "RECEIVED_IN_CASH":
      return "PAGO_RETIDO";
    case "REFUNDED":
      return "REEMBOLSADO";
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
      return "REEMBOLSO_PROCESSANDO";
    case "PARTIALLY_REFUNDED":
      return "PARCIALMENTE_REEMBOLSADO";
    case "OVERDUE":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
      return "FALHOU";
    default:
      return "PENDENTE";
  }
}
