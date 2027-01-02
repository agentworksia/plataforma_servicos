import { LABEL_SERVICO } from "@/lib/bookings/display";
import type { ResultadoEstorno } from "@/lib/bookings/estorno";

/** Partes comuns aos avisos. Quem envia, por e-mail e WhatsApp, é lib/email/notificacoes.ts. */

export const CONTATO = { name: true, telefone: true, whatsappRecusadoEm: true } as const;

export const nomeCurto = (nome: string | null | undefined) => (nome ?? "").trim().split(/\s+/)[0] || "tudo bem";
export const servico = (tipo: string) => LABEL_SERVICO[tipo] ?? "Serviço";

export function situacaoDoValor(pago: boolean, estorno: ResultadoEstorno | null): string {
  if (!pago) return "nada foi cobrado";
  if (estorno === "REEMBOLSADO") return "devolvido";
  if (estorno) return "devolução em andamento";
  return "sem devolução, por ter sido cancelado fora do prazo";
}
