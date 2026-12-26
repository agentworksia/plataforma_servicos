import "server-only";
import type {
  AssinaturaCriada,
  AssinaturaInput,
  CobrancaCriada,
  CriarCobrancaInput,
  FormaTrocada,
  LiberarRepasseInput,
  ParcelamentoInput,
  PaymentProvider,
  RepasseResultado,
  StatusCobranca,
  TrocarMetodoInput,
  WebhookEvento,
} from "./types";

// Implementação de desenvolvimento: nada sai pra fora. Cobranças "nascem" retidas,
// repasses são liberados na hora. Serve pra destravar todo o fluxo do MVP sem gateway real.
export class FakePaymentProvider implements PaymentProvider {
  readonly nome = "fake";

  async criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada> {
    const providerId = `fake_pay_${input.bookingId}_${Date.now()}`;
    console.info(`[payments:fake] cobrança criada ${providerId} (${input.valorCentavos} centavos, ${input.metodo})`);
    return {
      provider: this.nome,
      providerId,
      status: "PAGO_RETIDO",
      pixCopiaCola: input.metodo === "PIX" ? `00020126FAKE-${providerId}` : undefined,
      checkoutUrl: input.metodo === "CARTAO" ? `/pagamento/fake/${providerId}` : undefined,
    };
  }

  async consultarStatus(): Promise<StatusCobranca> {
    return "PAGO_RETIDO";
  }

  async reembolsar(providerId: string): Promise<"REEMBOLSADO"> {
    console.info(`[payments:fake] reembolso ${providerId}`);
    return "REEMBOLSADO";
  }

  async cancelarCobranca(providerId: string): Promise<void> {
    console.info(`[payments:fake] cobrança removida ${providerId}`);
  }

  async trocarMetodo({ providerId, metodo }: TrocarMetodoInput): Promise<FormaTrocada> {
    return metodo === "PIX"
      ? { pixCopiaCola: `00020126FAKE-${providerId}` }
      : { checkoutUrl: `/pagamento/fake/${providerId}` };
  }

  async trocarMetodoAssinatura(providerId: string): Promise<void> {
    console.info(`[payments:fake] forma de pagamento trocada ${providerId}`);
  }

  async liberarRepasse(input: LiberarRepasseInput): Promise<RepasseResultado> {
    const providerId = `fake_payout_${input.payoutId}_${Date.now()}`;
    console.info(`[payments:fake] repasse liberado ${providerId} (${input.valorCentavos} centavos)`);
    return { provider: this.nome, providerId, status: "PAGO" };
  }

  async consultarRepasse(_providerId: string): Promise<"PAGO" | "PENDENTE" | "FALHOU"> {
    return "PAGO";
  }

  async criarAssinatura(input: AssinaturaInput): Promise<AssinaturaCriada> {
    const providerId = `fake_sub_${input.assinaturaId}`;
    console.info(`[payments:fake] assinatura criada ${providerId} (${input.valorCentavos} centavos)`);
    return {
      provider: this.nome,
      providerId,
      pixCopiaCola: input.metodo === "PIX" ? `00020126FAKE-${providerId}` : undefined,
      checkoutUrl: input.metodo === "CARTAO" ? `/pagamento/fake/${providerId}` : undefined,
      proximaCobranca: input.primeiroVencimento,
    };
  }

  async cancelarAssinatura(providerId: string): Promise<void> {
    console.info(`[payments:fake] assinatura cancelada ${providerId}`);
  }

  async faturaAberta(): Promise<null> {
    return null;
  }

  async criarParcelamento(input: ParcelamentoInput): Promise<AssinaturaCriada> {
    const providerId = `fake_inst_${input.assinaturaId}_${Date.now()}`;
    console.info(`[payments:fake] parcelamento criado ${providerId} (${input.parcelas}x)`);
    return { provider: this.nome, providerId, checkoutUrl: `/pagamento/fake/${providerId}` };
  }

  async cancelarParcelamento(providerId: string): Promise<void> {
    console.info(`[payments:fake] parcelamento removido ${providerId}`);
  }

  async interpretarWebhook(): Promise<WebhookEvento> {
    // O provider fake não tem origem real de webhook, então nada que chegue aqui é
    // legítimo. Recusar (em vez de devolver IGNORADO com 200) mantém o endpoint
    // fechado enquanto o provedor de verdade não está ligado.
    throw new Error("Provider fake não recebe webhook.");
  }
}
