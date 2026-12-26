// Contrato de pagamento. O MVP roda com a implementação "fake"; o provider real é o
// Asaas (src/lib/payments/asaas.ts). Trocar de provedor = implementar esta interface
// e apontar PAYMENT_PROVIDER.

export type PaymentMethod = "PIX" | "CARTAO";

export type CriarCobrancaInput = {
  bookingId: string;
  valorCentavos: number;
  metodo: PaymentMethod;
  descricao: string;
  pagador: { nome: string; email: string; documento?: string };
  /** Último dia para pagar. */
  vencimento: Date;
};

export type CobrancaCriada = {
  provider: string;
  providerId: string;
  status: "PENDENTE" | "PAGO_RETIDO" | "FALHOU";
  pixCopiaCola?: string;
  checkoutUrl?: string;
  expiraEm?: Date;
};

export type StatusCobranca =
  | "PENDENTE"
  | "PAGO_RETIDO"
  | "FALHOU"
  | "REEMBOLSADO"
  | "PARCIALMENTE_REEMBOLSADO"
  | "REEMBOLSO_PROCESSANDO"
  /** Apagada no provedor: não dá mais para pagar. */
  | "REMOVIDA";

export type LiberarRepasseInput = {
  payoutId: string;
  professionalId: string;
  valorCentavos: number;
  /**
   * Chave Pix da profissional — o **único** destino de repasse. O cadastro a exige, e o
   * dinheiro cai no banco onde ela já recebe. A carteira Asaas foi removida de propósito:
   * valor parado lá só sai depois de ela ativar a conta e aprovar cadastro com documento
   * e selfie no Asaas, duas etapas fora da plataforma que ninguém adivinha.
   */
  chavePix: string;
  /** Tipo da chave como o cadastro guarda: CPF | EMAIL | TELEFONE | ALEATORIA. */
  tipoChavePix: string;
};

export type RepasseResultado = {
  provider: string;
  providerId: string;
  status: "LIBERADO" | "PAGO" | "FALHOU";
};


export type AssinaturaInput = {
  assinaturaId: string;
  valorCentavos: number;
  metodo: PaymentMethod;
  descricao: string;
  pagador: { nome: string; email: string; documento?: string };
  primeiroVencimento: Date;
};

/** Compra única no cartão, autorizada uma vez. `parcelas: 1` é à vista. */
export type ParcelamentoInput = {
  assinaturaId: string;
  valorParcelaCentavos: number;
  parcelas: number;
  descricao: string;
  pagador: { nome: string; email: string; documento?: string };
  vencimento: Date;
};

/** Onde pagar depois de trocar a forma de pagamento de uma cobrança em aberto. */
export type FormaTrocada = { checkoutUrl?: string; pixCopiaCola?: string };

export type TrocarMetodoInput = { providerId: string; metodo: PaymentMethod; valorCentavos: number; vencimento: Date };

export type AssinaturaCriada = {
  provider: string;
  providerId: string;
  checkoutUrl?: string;
  pixCopiaCola?: string;
  proximaCobranca?: Date;
};

/** Fatura em aberto de uma assinatura mensal. */
export type FaturaAberta = { providerId: string; valorCentavos: number; vencimento: Date; checkoutUrl?: string; pixCopiaCola?: string };

/**
 * Evento normalizado de webhook. `eventoId` é obrigatório fora de IGNORADO: é a chave
 * de idempotência — o provedor reenvia o mesmo evento enquanto não receber 200.
 */
export type WebhookEvento =
  /** `parcelado`: a assinatura foi paga como compra parcelada, e o período é liberado inteiro. */
  | { tipo: "PAGAMENTO_CONFIRMADO"; eventoId: string; providerId: string; assinaturaProviderId?: string; parcelado?: boolean }
  | { tipo: "PAGAMENTO_FALHOU"; eventoId: string; providerId: string; assinaturaProviderId?: string; vencida?: boolean }
  | { tipo: "REEMBOLSO_NEGADO"; eventoId: string; providerId: string; motivo: string }
  | { tipo: "REEMBOLSO_CONFIRMADO"; eventoId: string; providerId: string; valorCentavos: number }
  | { tipo: "IGNORADO" };

export interface PaymentProvider {
  readonly nome: string;
  criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada>;
  consultarStatus(providerId: string): Promise<StatusCobranca>;
  /**
   * Devolve o valor inteiro de cobrança **já paga**. Para cobrança não paga, `cancelarCobranca`.
   * Lança quando o provedor recusa. "Processando" ainda não é devolvido.
   */
  reembolsar(providerId: string): Promise<"REEMBOLSADO" | "REEMBOLSO_PROCESSANDO">;
  /**
   * Derruba uma cobrança que nunca foi paga, para ela parar de ser pagável.
   * Separada de `reembolsar` porque no Asaas são operações distintas e excludentes:
   * estorno só aceita cobrança recebida, remoção só aceita pendente ou vencida.
   */
  cancelarCobranca(providerId: string): Promise<void>;
  /** Muda Pix/cartão de uma cobrança ainda não paga, mantendo o mesmo id. Lança se já foi paga. */
  trocarMetodo(input: TrocarMetodoInput): Promise<FormaTrocada>;
  liberarRepasse(input: LiberarRepasseInput): Promise<RepasseResultado>;
  /** Estado atual de um repasse já enviado. O Pix pode sair "processando" e liquidar depois. */
  consultarRepasse(providerId: string): Promise<"PAGO" | "PENDENTE" | "FALHOU">;
  criarAssinatura(input: AssinaturaInput): Promise<AssinaturaCriada>;
  cancelarAssinatura(providerId: string): Promise<void>;
  /** Muda a forma de pagamento das próximas mensalidades, sem criar cobrança nova. */
  trocarMetodoAssinatura(providerId: string, metodo: PaymentMethod): Promise<void>;
  /**
   * Fatura em aberto que vence mais perto de `perto`, ou `null` se não há nenhuma. Pela data, e
   * não "a primeira": pode sobrar fatura velha de um mês sem uso. E nunca pela fatura do mês
   * exato: as de dezembro foram removidas no Asaas em 30/11/2026, e a próxima era a de janeiro.
   */
  faturaAberta(assinaturaProviderId: string, perto: Date): Promise<FaturaAberta | null>;
  criarParcelamento(input: ParcelamentoInput): Promise<AssinaturaCriada>;
  /** Só vale para parcelamento ainda não pago. */
  cancelarParcelamento(providerId: string): Promise<void>;
  /** Valida a autenticidade da requisição e devolve o evento. Lança se não autêntica. */
  interpretarWebhook(req: Request): Promise<WebhookEvento>;
}
