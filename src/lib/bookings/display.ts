import type { BookingStatus, PaymentMethod, PaymentStatus, PayoutStatus } from "@/generated/prisma/enums";

export const STATUS_BOOKING: Record<BookingStatus, { label: string; cor: "amarelo" | "verde" | "vermelho" | "neutro" }> = {
  AGUARDANDO_PROFISSIONAL: { label: "Aguardando profissional", cor: "amarelo" },
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", cor: "amarelo" },
  AGENDADO: { label: "Agendado", cor: "verde" },
  EM_ANDAMENTO: { label: "Em andamento", cor: "verde" },
  CONCLUIDO: { label: "Concluído", cor: "neutro" },
  CANCELADO: { label: "Cancelado", cor: "vermelho" },
};

export const STATUS_PAGAMENTO: Record<PaymentStatus, string> = {
  PENDENTE: "Pendente",
  PAGO_RETIDO: "Pago",
  LIBERADO: "Liberado",
  REEMBOLSADO: "Reembolsado",
  PARCIALMENTE_REEMBOLSADO: "Reembolso parcial",
  REEMBOLSO_PROCESSANDO: "Devolução em andamento",
  REEMBOLSO_RECUSADO: "Devolução recusada",
  FALHOU: "Falhou",
};

export const LABEL_METODO: Record<PaymentMethod, string> = { PIX: "Pix", CARTAO: "Cartão de crédito" };

export const STATUS_PAYOUT: Record<PayoutStatus, string> = {
  PENDENTE: "Pendente",
  LIBERADO: "Liberado",
  PAGO: "Pago",
  CANCELADO: "Cancelado",
};

export const LABEL_SERVICO: Record<string, string> = {
  DIARIA_PADRAO: "Diária de limpeza padrão",
  PASSADORIA: "Passadoria",
  POS_OBRA: "Limpeza pós-obra",
  CORPORATIVA: "Corporativa / governamental",
  DOG_WALKER: "Dog walker (passeio com cães)",
};
