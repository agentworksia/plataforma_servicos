import { MARCA } from "@/lib/marca";

/**
 * Modelos de mensagem do WhatsApp. Fora de uma conversa aberta pela pessoa a Meta só entrega
 * texto aprovado antes; `preparar` (index.ts) cadastra estes. Mudar um texto já aprovado exige
 * nome novo: a rotina só cria os que faltam, não edita.
 */
type Modelo = {
  texto: string;
  exemplo: string[];
  painel: "cliente" | "profissional" | "admin";
  /** Botões de resposta. O que cada um devolve vai em `enviarModelo`, na mesma ordem. */
  respostas?: readonly string[];
  /** Sem o botão "Abrir meu painel", para sobrar só a resposta. */
  semPainel?: true;
};

export const RODAPE = "Aviso automático. Para não receber, responda PARAR.";

export const MODELOS = {
  cliente_pagar_servico: {
    texto:
      "Olá, {{1}}! Uma profissional aceitou seu serviço de {{2}} para {{3}}. O valor é {{4}} e o horário fica reservado até {{5}}. Pague pelo seu painel na Prime Diárias para confirmar.",
    exemplo: ["Marina", "Diária de limpeza padrão", "12 de janeiro de 2027", "R$ 240,00", "05/01/2027 às 20:30"],
    painel: "cliente",
  },
  cliente_prazo_acabando: {
    texto:
      "Olá, {{1}}! Seu serviço de {{2}} para {{3}} ainda não foi pago. O prazo termina em {{4}}. Depois disso, a cobrança é cancelada e o horário volta para a fila.",
    exemplo: ["Marina", "Diária de limpeza padrão", "12 de janeiro de 2027", "05/01/2027 às 20:30"],
    painel: "cliente",
  },
  cliente_pagamento_confirmado: {
    texto:
      "Olá, {{1}}! Recebemos seu pagamento. {{2}} vai atender você em {{3}}, às {{4}}. O valor fica retido até o serviço ser concluído.",
    exemplo: ["Marina", "Rosângela", "12 de janeiro de 2027", "08:00"],
    painel: "cliente",
  },
  cliente_lembrete_vespera: {
    texto: "Olá, {{1}}! Lembrete: seu serviço de {{2}} é amanhã, às {{3}}, com {{4}}. Os detalhes estão no seu painel.",
    exemplo: ["Marina", "Diária de limpeza padrão", "08:00", "Rosângela"],
    painel: "cliente",
  },
  cliente_servico_concluido: {
    texto: `Olá, {{1}}! O serviço de {{2}} foi marcado como concluído por {{3}}. Se algo não saiu como combinado, escreva para ${MARCA.contato.email} em até 48 horas. Como foi este serviço? Toque em uma nota abaixo.`,
    exemplo: ["Marina", "Diária de limpeza padrão", "Rosângela"],
    painel: "cliente",
    // Da melhor para a pior: com mais de três botões o WhatsApp mostra dois e esconde o resto.
    respostas: ["5 - Ótimo", "4 - Bom", "3 - Regular", "2 - Ruim", "1 - Péssimo"],
    semPainel: true,
  },
  cliente_cancelamento: {
    texto:
      "Olá, {{1}}! Seu serviço de {{2}} em {{3}} foi cancelado. Situação do valor: {{4}}. Os detalhes estão no seu painel.",
    exemplo: ["Marina", "Diária de limpeza padrão", "12 de janeiro de 2027", "devolução em andamento"],
    painel: "cliente",
  },
  prof_cadastro_aprovado: {
    texto:
      "Olá, {{1}}! Seu cadastro na Prime Diárias foi aprovado. Ative seu plano e confira sua agenda no painel para começar a receber ofertas.",
    exemplo: ["Rosângela"],
    painel: "profissional",
  },
  prof_nova_oferta: {
    texto:
      "Olá, {{1}}! Há uma oferta de {{2}} em {{3}}, no dia {{4}}. Você recebe {{5}}. Aceite ou recuse pelos botões abaixo até {{6}}, horário de Brasília.",
    exemplo: ["Rosângela", "Diária de limpeza padrão", "Batel, Curitiba", "12 de janeiro de 2027", "R$ 204,00", "05/01/2027 às 09:30"],
    painel: "profissional",
    respostas: ["Aceitar", "Recusar"],
  },
  prof_servico_designado: {
    texto:
      "Olá, {{1}}! O serviço de {{2}} em {{3}}, no dia {{4}}, foi reservado para você. Confirme ou recuse no painel até {{5}}, horário de Brasília.",
    exemplo: ["Rosângela", "Diária de limpeza padrão", "Batel, Curitiba", "12 de janeiro de 2027", "05/01/2027 às 11:30"],
    painel: "profissional",
  },
  prof_servico_confirmado: {
    texto:
      "Olá, {{1}}! A cliente pagou e o serviço de {{2}} está confirmado. Dia: {{3}}. Horário: {{4}}. Endereço: {{5}}. Cliente: {{6}}. Os detalhes também estão no seu painel.",
    exemplo: [
      "Rosângela",
      "Diária de limpeza padrão",
      "12 de janeiro de 2027",
      "08:00 às 14:00",
      "Rua Exemplo, 120, apto 31 — Batel, Curitiba/PR, CEP 80420-000 (portão azul)",
      "Marina",
    ],
    painel: "profissional",
  },
  prof_servico_retirado: {
    texto:
      "Olá, {{1}}! O serviço de {{2}} em {{3}}, no dia {{4}}, às {{5}}, saiu da sua agenda. Motivo: {{6}}. Não é preciso ir ao endereço.",
    exemplo: ["Rosângela", "Diária de limpeza padrão", "Batel, Curitiba", "12 de janeiro de 2027", "08:00", "a cliente cancelou o serviço"],
    painel: "profissional",
  },
  prof_mensalidade_aberta: {
    texto:
      "Olá, {{1}}! A mensalidade do seu plano na Prime Diárias, no valor de {{2}}, está em aberto. Seu acesso às ofertas {{3}}. Você pode pagar pelo painel, por Pix ou cartão de crédito.",
    exemplo: ["Rosângela", "R$ 17,99", "vai até 12/01/2027 às 20:30"],
    painel: "profissional",
  },
  admin_agendamento: {
    texto:
      "Aviso da administração: {{1}}. Serviço de {{2}} em {{3}}, no dia {{4}}. Cliente: {{5}}. Profissional: {{6}}. Veja os detalhes no painel.",
    exemplo: ["Serviço cancelado", "Diária de limpeza padrão", "Batel, Curitiba", "12 de janeiro de 2027 às 08:00", "Marina", "Rosângela"],
    painel: "admin",
  },
  admin_nova_mensagem: {
    texto: "Aviso da administração: {{1}} escreveu para o atendimento da Prime Diárias. Abra o painel para ler e responder.",
    exemplo: ["Marina"],
    painel: "admin",
  },
  prof_repasse_enviado: {
    texto:
      "Olá, {{1}}! Enviamos seu repasse de {{2}} por Pix, referente ao serviço de {{3}}. O prazo de crédito depende do seu banco.",
    exemplo: ["Rosângela", "R$ 204,00", "12 de janeiro de 2027"],
    painel: "profissional",
  },
} satisfies Record<string, Modelo>;

export type NomeModelo = keyof typeof MODELOS;

export function modelo(nome: NomeModelo): Modelo {
  return MODELOS[nome];
}
