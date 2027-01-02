import "server-only";
import { db } from "@/lib/db";
import { CONTATO } from "@/lib/whatsapp/avisos";
import type { BookingStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";

/** Enquanto o serviço não começou, o admin edita e cancela. */
export const EM_ABERTO: BookingStatus[] = ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "AGENDADO"];

const EXCLUIVEL: BookingStatus[] = ["AGUARDANDO_PROFISSIONAL", "AGUARDANDO_PAGAMENTO", "CANCELADO"];

/** Por que não dá para excluir, ou `null` se dá. Registro de dinheiro que entrou fica guardado. */
export function impedimentoParaExcluir(b: {
  status: BookingStatus;
  payment: { status: string } | null;
  payout: { id: string } | null;
}): string | null {
  if (b.payout || (b.payment && !["PENDENTE", "FALHOU"].includes(b.payment.status))) {
    return "Este serviço tem pagamento registrado e não pode ser excluído. O histórico financeiro precisa ser guardado.";
  }
  return EXCLUIVEL.includes(b.status) ? null : "Só dá para excluir serviço sem pagamento que ainda espera ou foi cancelado.";
}

export const SELECT_GESTAO = {
  id: true,
  tipoServico: true,
  data: true,
  inicioMin: true,
  duracaoMinutos: true,
  status: true,
  valorTotal: true,
  repasseProfissional: true,
  designadoEm: true,
  recusaAte: true,
  recebimentoConfirmadoEm: true,
  metodoPagamento: true,
  pagamentoExpiraEm: true,
  lembretePagamentoEm: true,
  observacoesCliente: true,
  canceladoEm: true,
  canceladoPor: true,
  motivoCancelamento: true,
  criadoEm: true,
  address: {
    select: { logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, uf: true, cep: true, referencia: true },
  },
  payment: {
    select: { status: true, valor: true, metodo: true, pagoEm: true, checkoutUrl: true, reembolsadoEm: true, reembolsoMotivo: true },
  },
  payout: { select: { id: true } },
  review: { select: { id: true } },
  client: { select: { user: { select: CONTATO } } },
  professional: { select: { user: { select: CONTATO } } },
  offers: {
    where: { status: "PENDENTE" },
    select: { expiraEm: true, professional: { select: { user: { select: CONTATO } } } },
  },
  avisos: { orderBy: { criadoEm: "desc" } },
} satisfies Prisma.BookingSelect;

export type AgendamentoDoPainel = Prisma.BookingGetPayload<{ select: typeof SELECT_GESTAO }>;

/** Outro serviço da mesma profissional no mesmo dia e horário. */
export async function temConflito(
  professionalId: string,
  exceto: string,
  quando: { data: Date; inicioMin: number; duracaoMinutos: number },
): Promise<boolean> {
  const doDia = await db.booking.findMany({
    where: {
      professionalId,
      id: { not: exceto },
      data: quando.data,
      status: { in: ["AGUARDANDO_PAGAMENTO", "AGENDADO", "EM_ANDAMENTO"] },
    },
    select: { inicioMin: true, duracaoMinutos: true },
  });
  const fim = quando.inicioMin + quando.duracaoMinutos;
  return doDia.some((b) => quando.inicioMin < b.inicioMin + b.duracaoMinutos && b.inicioMin < fim);
}
