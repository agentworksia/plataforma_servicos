import type { NomeModelo } from "@/lib/whatsapp/modelos";

/** O que cada aviso diz, para o admin. A chave é o nome do modelo; o e-mail equivalente usa a mesma. */
const LABEL_AVISO: Record<NomeModelo | "servico_alterado", string> = {
  cliente_pagar_servico: "Cobrança do serviço",
  cliente_prazo_acabando: "Prazo para pagar acabando",
  cliente_pagamento_confirmado: "Pagamento confirmado",
  cliente_lembrete_vespera: "Lembrete da véspera",
  cliente_servico_concluido: "Pedido de avaliação",
  cliente_cancelamento: "Cancelamento",
  prof_cadastro_aprovado: "Cadastro aprovado",
  prof_nova_oferta: "Oferta de serviço",
  prof_servico_designado: "Serviço designado",
  prof_servico_confirmado: "Serviço confirmado, com endereço",
  prof_servico_retirado: "Serviço retirado da agenda",
  prof_mensalidade_aberta: "Mensalidade em aberto",
  prof_repasse_enviado: "Repasse enviado",
  admin_agendamento: "Aviso da administração",
  admin_nova_mensagem: "Nova mensagem no atendimento",
  servico_alterado: "Serviço alterado",
};

export const CONTA_BLOQUEADA = 131031;

const MOTIVO: Record<number, string> = {
  [CONTA_BLOQUEADA]: "A Meta bloqueou a conta do WhatsApp.",
  131026: "O número não pode receber. Pode não ter WhatsApp.",
  131042: "Há um problema de pagamento na conta da Meta.",
  131049: "A Meta segurou a mensagem para não sobrecarregar a pessoa.",
};

export function rotuloDoAviso(tipo: string | null): string {
  if (!tipo) return "Mensagem sem identificação";
  return (LABEL_AVISO as Record<string, string>)[tipo] ?? tipo;
}

export function motivoDaFalha(a: { codigo: number | null; motivo: string | null }): string {
  const texto = (a.codigo && MOTIVO[a.codigo]) || a.motivo || "Motivo não informado.";
  return a.codigo ? `${texto} (código ${a.codigo})` : texto;
}

export const LABEL_CANAL = { EMAIL: "E-mail", WHATSAPP: "WhatsApp" } as const;
