import "server-only";
import { env } from "@/lib/env";
import type { AgendamentoDoPainel } from "@/lib/admin/gestao";
import { formatBRL, formatData, formatEndereco, formatInstante, hojeEmBrasilia, minutosParaHora } from "@/lib/format";
import { MARCA } from "@/lib/marca";
import { nomeCurto, servico } from "./avisos";
import { modelo, type NomeModelo } from "./modelos";

/**
 * Avisos que uma pessoa da equipe envia do próprio WhatsApp: o link abre a conversa com o texto
 * pronto. Não passa pela API da Meta. Os textos são os dos modelos, sem o que só vale para botão.
 */

export type AvisoManual = { tipo: NomeModelo; para: "cliente" | "profissional"; rotulo: string; destino: string; href: string };

type Contato = { name: string | null; telefone: string | null; whatsappRecusadoEm: Date | null };

const TROCAS: Partial<Record<NomeModelo, [string, string][]>> = {
  cliente_servico_concluido: [
    ["Toque em uma nota abaixo.", "Dê uma nota de 1 a 5 pelo painel."],
    [`escreva para ${MARCA.contato.email}`, "responda por aqui"],
  ],
  prof_nova_oferta: [["pelos botões abaixo", "no painel"]],
};

/** `numero` com DDI. */
export function linkDaConversa(numero: string, texto: string): string {
  return `https://wa.me/${numero.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
}

function texto(tipo: NomeModelo, valores: string[], caminho: string): string {
  // A troca vem antes dos valores: o que a pessoa digitou no cadastro entra como está.
  const base = (TROCAS[tipo] ?? []).reduce((t, [de, por]) => t.replace(de, por), modelo(tipo).texto);
  return `${base.replace(/\{\{(\d+)\}\}/g, (_, n: string) => valores[Number(n) - 1] ?? "")}\n\n${env.NEXT_PUBLIC_APP_URL}${caminho}`;
}

function situacaoDoCancelado(status: string | undefined): string {
  if (!status || status === "PENDENTE" || status === "FALHOU") return "nada foi cobrado";
  if (status === "REEMBOLSADO") return "devolvido";
  if (status === "REEMBOLSO_PROCESSANDO" || status === "REEMBOLSO_RECUSADO") return "devolução em andamento";
  return "veja no painel";
}

/** O que faz sentido enviar na situação atual do serviço, na ordem de importância. */
export function avisosManuais(b: AgendamentoDoPainel, agora = new Date()): AvisoManual[] {
  const lista: AvisoManual[] = [];
  const cliente = b.client.user;
  const prof = b.professional?.user;
  const tipo = servico(b.tipoServico);
  const dia = formatData(b.data);
  const hora = minutosParaHora(b.inicioMin);
  const onde = `${b.address.bairro}, ${b.address.cidade}`;

  const incluir = (quem: Contato, para: AvisoManual["para"], nome: NomeModelo, rotulo: string, valores: string[], caminho: string) => {
    const digitos = quem.telefone?.replace(/\D/g, "");
    if (!digitos || quem.whatsappRecusadoEm) return;
    const numero = digitos.length > 11 ? digitos : `55${digitos}`;
    lista.push({
      tipo: nome,
      para,
      rotulo,
      destino: digitos,
      href: linkDaConversa(numero, texto(nome, [nomeCurto(quem.name), ...valores], caminho)),
    });
  };
  const aCliente = (nome: NomeModelo, rotulo: string, valores: string[]) =>
    incluir(cliente, "cliente", nome, rotulo, valores, `/cliente/agendamentos/${b.id}`);
  const aProfissional = (nome: NomeModelo, rotulo: string, valores: string[], caminho = "/profissional") => {
    if (prof) incluir(prof, "profissional", nome, rotulo, valores, caminho);
  };

  const oferta = b.offers[0];
  if (b.status === "AGUARDANDO_PROFISSIONAL" && oferta && oferta.expiraEm > agora) {
    incluir(
      oferta.professional.user, "profissional", "prof_nova_oferta", "Oferta",
      [tipo, onde, dia, formatBRL(b.repasseProfissional), formatInstante(oferta.expiraEm)], "/profissional",
    );
  }

  if (b.status === "AGUARDANDO_PAGAMENTO" && b.payment?.status === "PENDENTE" && b.pagamentoExpiraEm && b.pagamentoExpiraEm > agora) {
    aCliente("cliente_pagar_servico", "Cobrança", [tipo, dia, formatBRL(b.valorTotal), formatInstante(b.pagamentoExpiraEm)]);
  }

  const aConfirmar = b.designadoEm && !b.recebimentoConfirmadoEm && b.recusaAte && b.recusaAte > agora;
  if (aConfirmar && (b.status === "AGUARDANDO_PAGAMENTO" || b.status === "AGENDADO")) {
    aProfissional("prof_servico_designado", "Pedir confirmação", [tipo, onde, dia, formatInstante(b.recusaAte!)]);
  }

  if (b.status === "AGENDADO" || b.status === "EM_ANDAMENTO") {
    aProfissional("prof_servico_confirmado", "Endereço", [
      tipo,
      dia,
      `${hora} às ${minutosParaHora(b.inicioMin + b.duracaoMinutos)}`,
      formatEndereco(b.address) + (b.address.referencia ? ` (${b.address.referencia})` : ""),
      nomeCurto(cliente.name),
    ], `/profissional/servicos/${b.id}`);
  }
  if (b.status === "AGENDADO" && prof) {
    aCliente("cliente_pagamento_confirmado", "Pagamento confirmado", [nomeCurto(prof.name), dia, hora]);
    if (b.data.toISOString().slice(0, 10) === new Date(hojeEmBrasilia().getTime() + 86_400_000).toISOString().slice(0, 10)) {
      aCliente("cliente_lembrete_vespera", "Lembrete de amanhã", [tipo, hora, nomeCurto(prof.name)]);
    }
  }

  if (b.status === "CONCLUIDO" && prof && !b.review) {
    aCliente("cliente_servico_concluido", "Pedir avaliação", [tipo, nomeCurto(prof.name)]);
  }

  if (b.status === "CANCELADO" && b.data >= hojeEmBrasilia()) {
    aCliente("cliente_cancelamento", "Cancelamento", [tipo, dia, situacaoDoCancelado(b.payment?.status)]);
    aProfissional("prof_servico_retirado", "Cancelamento", [tipo, onde, dia, hora, "o serviço foi cancelado"]);
  }
  return lista;
}
