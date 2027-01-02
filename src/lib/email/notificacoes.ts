import "server-only";
import { registrarAviso } from "@/lib/avisos/registro";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { MARCA } from "@/lib/marca";
import { enviarAosAdmins, enviarModelo, envioLigado, primeiraVez } from "@/lib/whatsapp";
import { CONTATO, nomeCurto, servico } from "@/lib/whatsapp/avisos";
import { LABEL_METODO, LABEL_SERVICO, STATUS_BOOKING, STATUS_PAGAMENTO } from "@/lib/bookings/display";
import {
  formatBRL,
  formatData,
  formatDuracao,
  formatEndereco,
  formatInstante,
  formatTelefone,
  hojeEmBrasilia,
  minutosAgoraEmBrasilia,
  minutosParaHora,
} from "@/lib/format";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Avisos por e-mail: para a profissional, sobre serviço que chegou para ela; para a cliente,
 * sobre a cobrança e o prazo para pagar; para os admins, sobre cada etapa de um agendamento.
 *
 * Nada aqui pode derrubar o fluxo que chamou: uma oferta criada com e-mail falho ainda é
 * uma oferta válida, e uma recusa registrada com e-mail falho ainda é uma recusa. Então
 * toda função engole o erro e só registra no log.
 */

const COR_MARCA = "#14355c";
const COR_URGENTE = "#b4530f";

// Dado vindo do usuário (nome escolhido no cadastro, bairro digitado no endereço) entra no
// corpo HTML do e-mail. Sem escapar, um cadastro com markup no nome vira phishing assinado
// pelo nosso domínio verificado, enviado aos admins. Escapa nos pontos de interpolação; o
// HTML fixo dos helpers (<strong>, <table>…) continua intacto.
function esc(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(corpo: string, acao?: { texto: string; url: string }): string {
  const botao = acao
    ? `<p style="margin:28px 0 8px">
    <a href="${esc(acao.url)}" style="display:inline-block;background:${COR_MARCA};color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${acao.texto}</a>
  </p>`
    : "";
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;color:#2b2724;line-height:1.6">
  ${corpo}
  ${botao}
  <p style="margin-top:28px;font-size:13px;color:#8a8178">${MARCA.nome} — ${MARCA.regiaoCurta}</p>
</div>`;
}

function linha(rotulo: string, valor: string): string {
  return `<tr><td style="padding:3px 16px 3px 0;color:#8a8178;vertical-align:top">${rotulo}</td><td>${valor}</td></tr>`;
}

type ServicoParaEmail = {
  tipoServico: string;
  data: Date;
  inicioMin: number;
  duracaoMinutos: number;
  address: { bairro: string; cidade: string };
};

function tabelaDoServico(b: ServicoParaEmail, extras: string = ""): string {
  const fim = minutosParaHora(b.inicioMin + b.duracaoMinutos);
  return `<table style="margin:18px 0;border-collapse:collapse;font-size:15px">
  ${linha("Serviço", `<strong>${LABEL_SERVICO[b.tipoServico] ?? "Serviço"}</strong>`)}
  ${linha("Quando", `${formatData(b.data)}, ${minutosParaHora(b.inicioMin)} às ${fim} (${formatDuracao(b.duracaoMinutos)})`)}
  ${linha("Onde", `${esc(b.address.bairro)}, ${esc(b.address.cidade)}`)}
  ${extras}
</table>`;
}

function podeEnviar(): boolean {
  return !!env.RESEND_API_KEY && !!env.EMAIL_FROM;
}

const painel = () => `${env.NEXT_PUBLIC_APP_URL}/profissional`;
const painelAdmin = () => `${env.NEXT_PUBLIC_APP_URL}/admin/agendamentos`;
const primeiroNome = (nome: string | null) => esc((nome ?? "").trim().split(/\s+/)[0] || "Olá");

/** `aviso` faz o envio aparecer no painel, no cartão do serviço. */
async function enviar(para: string | string[], assunto: string, html: string, aviso?: { bookingId: string; tipo: string }) {
  const { enviarEmail } = await import("@/lib/email");
  if (!aviso) {
    await enviarEmail({ para, assunto, html });
    return;
  }
  const registro = { ...aviso, canal: "EMAIL" as const, destino: String(para) };
  try {
    const r = await enviarEmail({ para, assunto, html });
    await registrarAviso({ ...registro, status: "ENVIADA", externoId: r?.id });
  } catch (err) {
    const motivo = (err as { message?: string } | null)?.message ?? "O provedor de e-mail recusou.";
    await registrarAviso({ ...registro, status: "FALHOU", motivo });
    throw err;
  }
}

/**
 * Oferta nova: pergunta se ela quer pegar a diária. O endereço completo não vai no
 * e-mail de propósito — antes de aceitar ela vê bairro e cidade, igual ao painel.
 */
export async function avisarOfertaNova(offerId: string): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const oferta = await db.bookingOffer.findUnique({
      where: { id: offerId },
      select: {
        bookingId: true,
        expiraEm: true,
        abrangeSerie: true,
        professional: { select: { user: { select: { ...CONTATO, email: true } } } },
        booking: {
          select: {
            tipoServico: true,
            data: true,
            inicioMin: true,
            duracaoMinutos: true,
            repasseProfissional: true,
            urgente: true,
            address: { select: { bairro: true, cidade: true } },
          },
        },
      },
    });
    if (!oferta?.professional.user.email) return;
    const b = oferta.booking;
    const prof = oferta.professional.user;
    // Antes do e-mail: se ele falhar, o catch encerra a função.
    await enviarModelo(prof, "prof_nova_oferta", [
      nomeCurto(prof.name),
      servico(b.tipoServico),
      `${b.address.bairro}, ${b.address.cidade}`,
      formatData(b.data),
      formatBRL(b.repasseProfissional),
      formatInstante(oferta.expiraEm),
    ], [`oferta:${offerId}:sim`, `oferta:${offerId}:nao`], oferta.bookingId);

    const serie = oferta.abrangeSerie
      ? `<p>Esta oferta é da <strong>série inteira</strong>: aceitando, as próximas datas também ficam reservadas para você.</p>`
      : "";
    // Urgente = serviço já pago que voltou à fila. A cliente está esperando, então o
    // e-mail diz isso em vez de fingir que é uma oferta comum.
    const urgencia = b.urgente
      ? `<p style="border-left:3px solid ${COR_URGENTE};padding:4px 0 4px 12px;color:${COR_URGENTE}"><strong>Urgente:</strong> esta diária já está paga pela cliente e ficou sem profissional. Se você puder pegar, ela é sua na hora.</p>`
      : "";

    await enviar(
      oferta.professional.user.email,
      `${b.urgente ? "URGENTE — " : ""}Nova diária para você em ${b.address.cidade} — quer pegar?`,
      layout(
        `<p>${primeiroNome(oferta.professional.user.name)}, apareceu uma diária para você. Quer pegar?</p>
${urgencia}
${tabelaDoServico(b)}
<p style="font-size:18px">Você recebe <strong>${formatBRL(b.repasseProfissional)}</strong> por este serviço.</p>
${serie}
<p>Responda até <strong>${formatInstante(oferta.expiraEm)}</strong>. Depois desse prazo a diária é oferecida para a próxima da fila.</p>`,
        { texto: "Aceitar ou recusar", url: painel() },
      ),
      { bookingId: oferta.bookingId, tipo: "prof_nova_oferta" },
    );
  } catch (err) {
    console.error("[aviso] e-mail de oferta falhou", offerId, err);
  }
}

/**
 * Serviço que o admin designou direto para ela. Pede a confirmação de recebimento e
 * deixa claro que recusar é uma opção, com o prazo: não há vínculo de trabalho, ela não
 * é obrigada a aceitar uma diária que não escolheu.
 */
export async function avisarDesignacao(bookingId: string): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const b = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        tipoServico: true,
        data: true,
        inicioMin: true,
        duracaoMinutos: true,
        repasseProfissional: true,
        recusaAte: true,
        status: true,
        address: { select: { bairro: true, cidade: true } },
        professional: { select: { user: { select: { ...CONTATO, email: true } } } },
      },
    });
    if (!b?.professional?.user.email) return;
    if (b.recusaAte) {
      const prof = b.professional.user;
      await enviarModelo(prof, "prof_servico_designado", [
        nomeCurto(prof.name),
        servico(b.tipoServico),
        `${b.address.bairro}, ${b.address.cidade}`,
        formatData(b.data),
        formatInstante(b.recusaAte),
      ], [], bookingId);
    }

    const prazo = b.recusaAte
      ? `<p>Se você <strong>não puder atender</strong>, recuse até <strong>${formatInstante(b.recusaAte)}</strong>${b.status === "AGENDADO" ? " — a cliente já pagou, e quanto antes" : ". Quanto antes"} você avisar, mais tempo temos para encontrar outra profissional. Recusar não prejudica você em nada.</p>`
      : `<p>Se você não puder atender, avise a plataforma o quanto antes.</p>`;

    await enviar(
      b.professional.user.email,
      `Uma diária foi designada para você em ${b.address.cidade} — ${formatData(b.data)}`,
      layout(
        `<p>${primeiroNome(b.professional.user.name)}, este serviço foi designado para você. Confirme no painel que você recebeu e vai atender.</p>
${tabelaDoServico(b)}
<p style="font-size:18px">Você recebe <strong>${formatBRL(b.repasseProfissional)}</strong> por este serviço.</p>
${prazo}
<p>O endereço completo e os dados da cliente ficam no painel depois da confirmação.</p>`,
        { texto: "Confirmar ou recusar", url: painel() },
      ),
      { bookingId, tipo: "prof_servico_designado" },
    );
  } catch (err) {
    console.error("[aviso] e-mail de designação falhou", bookingId, err);
  }
}

/**
 * Cobrança para a cliente: uma quando nasce, outra perto do fim do prazo. A cobrança só existe
 * depois do aceite, horas depois de ela agendar — sem aviso, o prazo corria sem ela saber.
 */
export async function avisarCobrancaACliente(bookingId: string, momento: "NOVA" | "LEMBRETE"): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const b = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        tipoServico: true,
        data: true,
        inicioMin: true,
        duracaoMinutos: true,
        valorTotal: true,
        pagamentoExpiraEm: true,
        metodoPagamento: true,
        address: { select: { bairro: true, cidade: true } },
        client: { select: { user: { select: { ...CONTATO, email: true } } } },
      },
    });
    if (!b?.client.user.email || !b.pagamentoExpiraEm) return;

    const nome = primeiroNome(b.client.user.name);
    const prazo = formatInstante(b.pagamentoExpiraEm);
    const nova = momento === "NOVA";
    const cliente = b.client.user;
    const comuns = [nomeCurto(cliente.name), servico(b.tipoServico), formatData(b.data)];
    if (nova) await enviarModelo(cliente, "cliente_pagar_servico", [...comuns, formatBRL(b.valorTotal), prazo], [], bookingId);
    else await enviarModelo(cliente, "cliente_prazo_acabando", [...comuns, prazo], [], bookingId);
    await enviar(
      b.client.user.email,
      nova
        ? `Uma profissional aceitou: pague até ${prazo} para confirmar`
        : `Seu prazo para pagar termina ${prazo}`,
      layout(
        `<p>${nome}, ${
          nova
            ? "uma profissional aceitou o seu serviço. Falta só o pagamento para confirmar."
            : "o seu serviço ainda não foi pago e o prazo está acabando."
        }</p>
${tabelaDoServico(b, linha("Valor", `<strong>${formatBRL(b.valorTotal)}</strong> (${LABEL_METODO[b.metodoPagamento]})`))}
<p>O horário está reservado para você até <strong>${prazo}</strong>. Depois disso a cobrança é cancelada e ele volta para a fila.</p>
<p style="font-size:14px;color:#8a8178">Já pagou? Pode ignorar este aviso. O valor fica retido até o serviço ser concluído.</p>`,
        { texto: "Ver e pagar", url: `${env.NEXT_PUBLIC_APP_URL}/cliente/agendamentos/${bookingId}` },
      ),
      { bookingId, tipo: nova ? "cliente_pagar_servico" : "cliente_prazo_acabando" },
    );
  } catch (err) {
    console.error("[aviso] e-mail de cobrança falhou", bookingId, momento, err);
  }
}

const SELECT_CONFIRMADO = {
  id: true,
  tipoServico: true,
  data: true,
  inicioMin: true,
  duracaoMinutos: true,
  address: {
    select: { logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, uf: true, cep: true, referencia: true },
  },
  client: { select: { user: { select: { ...CONTATO, email: true } } } },
  professional: { select: { user: { select: { ...CONTATO, email: true } } } },
} satisfies Prisma.BookingSelect;

type Confirmado = Prisma.BookingGetPayload<{ select: typeof SELECT_CONFIRMADO }>;

/** Único aviso com o endereço completo: só sai com o serviço aceito e pago. */
async function confirmarParaProfissional(b: Confirmado): Promise<void> {
  if (!b.professional) return;
  try {
    const prof = b.professional.user;
    const horario = `${minutosParaHora(b.inicioMin)} às ${minutosParaHora(b.inicioMin + b.duracaoMinutos)}`;
    await enviarModelo(prof, "prof_servico_confirmado", [
      nomeCurto(prof.name),
      servico(b.tipoServico),
      formatData(b.data),
      horario,
      formatEndereco(b.address) + (b.address.referencia ? ` (${b.address.referencia})` : ""),
      nomeCurto(b.client.user.name),
    ], [], b.id);

    if (!podeEnviar() || !prof.email) return;
    const extras = [
      linha("Endereço", `<strong>${esc(formatEndereco(b.address))}</strong>`),
      b.address.referencia ? linha("Referência", esc(b.address.referencia)) : "",
      linha("Cliente", esc(nomeCurto(b.client.user.name))),
    ].join("\n  ");
    await enviar(
      prof.email,
      `Serviço confirmado: ${formatData(b.data)}, ${minutosParaHora(b.inicioMin)}. Veja o endereço`,
      layout(
        `<p>${primeiroNome(prof.name)}, a cliente pagou e este serviço está confirmado.</p>
${tabelaDoServico(b, extras)}`,
        { texto: "Ver no painel", url: `${env.NEXT_PUBLIC_APP_URL}/profissional/servicos/${b.id}` },
      ),
      { bookingId: b.id, tipo: "prof_servico_confirmado" },
    );
  } catch (err) {
    console.error("[aviso] confirmação à profissional falhou", b.id, err);
  }
}

/** Serviço já pago que mudou de profissional, horário ou endereço: ela precisa do endereço. */
export async function avisarNovaProfissional(bookingId: string): Promise<void> {
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId }, select: SELECT_CONFIRMADO });
    if (b) await confirmarParaProfissional(b);
  } catch (err) {
    console.error("[aviso] nova profissional falhou", bookingId, err);
  }
}

export async function avisarPagamentoConfirmado(bookingId: string): Promise<void> {
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId }, select: SELECT_CONFIRMADO });
    if (!b?.professional) return;
    // Primeiro a profissional: sem o endereço ela não chega. Cada aviso trata o próprio erro.
    await confirmarParaProfissional(b);

    const cliente = b.client.user;
    const prof = nomeCurto(b.professional.user.name);
    await enviarModelo(cliente, "cliente_pagamento_confirmado", [
      nomeCurto(cliente.name), prof, formatData(b.data), minutosParaHora(b.inicioMin),
    ], [], bookingId);

    if (!podeEnviar() || !cliente.email) return;
    await enviar(
      cliente.email,
      `Pagamento confirmado: ${formatData(b.data)}, ${minutosParaHora(b.inicioMin)}`,
      layout(
        `<p>${primeiroNome(cliente.name)}, recebemos seu pagamento. ${esc(prof)} vai atender você.</p>
${tabelaDoServico(b)}
<p style="font-size:14px;color:#8a8178">O valor fica retido até o serviço ser concluído.</p>`,
        { texto: "Ver os detalhes", url: `${env.NEXT_PUBLIC_APP_URL}/cliente/agendamentos/${bookingId}` },
      ),
      { bookingId, tipo: "cliente_pagamento_confirmado" },
    );
  } catch (err) {
    console.error("[aviso] pagamento confirmado falhou", bookingId, err);
  }
}

/** Só WhatsApp: o e-mail da aprovação sai em lib/admin/professionals.ts. */
export async function avisarAprovacao(professionalId: string): Promise<void> {
  try {
    const p = await db.professionalProfile.findUnique({ where: { id: professionalId }, select: { user: { select: CONTATO } } });
    if (p) await enviarModelo(p.user, "prof_cadastro_aprovado", [nomeCurto(p.user.name)]);
  } catch (err) {
    console.error("[aviso] aprovação falhou", professionalId, err);
  }
}

/** Lembrete à cliente na véspera, a partir das 9 h e até as 20 h. Chamado pelo cron. */
export async function lembrarVespera(): Promise<number> {
  const minutos = minutosAgoraEmBrasilia();
  if (minutos < 9 * 60 || minutos >= 20 * 60 || !(podeEnviar() || (await envioLigado()))) return 0;
  const amanha = new Date(hojeEmBrasilia().getTime() + 86_400_000);
  const lista = await db.booking.findMany({
    where: { status: "AGENDADO", data: amanha, professionalId: { not: null } },
    select: SELECT_CONFIRMADO,
  });
  let enviados = 0;
  for (const b of lista) {
    if (!(await primeiraVez(`vespera:${b.id}:${b.data.toISOString().slice(0, 10)}`, "AVISO"))) continue;
    try {
      const cliente = b.client.user;
      const prof = nomeCurto(b.professional?.user.name);
      await enviarModelo(cliente, "cliente_lembrete_vespera", [
        nomeCurto(cliente.name), servico(b.tipoServico), minutosParaHora(b.inicioMin), prof,
      ], [], b.id);
      if (podeEnviar() && cliente.email) {
        await enviar(
          cliente.email,
          `Seu serviço é amanhã, às ${minutosParaHora(b.inicioMin)}`,
          layout(
            `<p>${primeiroNome(cliente.name)}, lembrete: seu serviço é amanhã, com ${esc(prof)}.</p>
${tabelaDoServico(b)}`,
            { texto: "Ver os detalhes", url: `${env.NEXT_PUBLIC_APP_URL}/cliente/agendamentos/${b.id}` },
          ),
          { bookingId: b.id, tipo: "cliente_lembrete_vespera" },
        );
      }
      enviados++;
    } catch (err) {
      console.error("[aviso] lembrete da véspera falhou", b.id, err);
    }
  }
  return enviados;
}

/** Serviço concluído: pede a avaliação à cliente. */
export async function avisarConclusao(bookingId: string): Promise<void> {
  try {
    const b = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        tipoServico: true,
        data: true,
        inicioMin: true,
        duracaoMinutos: true,
        address: { select: { bairro: true, cidade: true } },
        client: { select: { user: { select: { ...CONTATO, email: true } } } },
        professional: { select: { user: { select: { name: true } } } },
      },
    });
    if (!b?.professional) return;
    const cliente = b.client.user;
    const prof = nomeCurto(b.professional.user.name);
    await enviarModelo(
      cliente,
      "cliente_servico_concluido",
      [nomeCurto(cliente.name), servico(b.tipoServico), prof],
      [5, 4, 3, 2, 1].map((nota) => `nota:${bookingId}:${nota}`),
      bookingId,
    );

    if (!podeEnviar() || !cliente.email) return;
    await enviar(
      cliente.email,
      "Serviço concluído: como foi?",
      layout(
        `<p>${primeiroNome(cliente.name)}, o seu serviço foi marcado como concluído por ${esc(prof)}. Como foi?</p>
${tabelaDoServico(b)}
<p>Dê uma nota de 1 a 5 e, se quiser, deixe um comentário.</p>
<p style="font-size:14px;color:#8a8178">Se algo não saiu como combinado, escreva para ${MARCA.contato.email} em até 48 horas. Já avaliou? Pode ignorar este aviso.</p>`,
        { texto: "Avaliar o serviço", url: `${env.NEXT_PUBLIC_APP_URL}/cliente/agendamentos/${bookingId}` },
      ),
      { bookingId, tipo: "cliente_servico_concluido" },
    );
  } catch (err) {
    console.error("[aviso] conclusão falhou", bookingId, err);
  }
}

/** Só com o Pix confirmado pelo banco. A marca evita repetir se duas telas confirmarem juntas. */
export async function avisarRepasse(payoutId: string): Promise<void> {
  try {
    const p = await db.payout.findUnique({
      where: { id: payoutId },
      select: {
        valor: true,
        bookingId: true,
        booking: { select: { data: true } },
        professional: { select: { user: { select: { ...CONTATO, email: true } } } },
      },
    });
    if (!p || !(await primeiraVez(`repasse:${payoutId}`, "AVISO"))) return;
    const prof = p.professional.user;
    const valor = formatBRL(p.valor);
    const dia = formatData(p.booking.data);
    await enviarModelo(prof, "prof_repasse_enviado", [nomeCurto(prof.name), valor, dia], [], p.bookingId);

    if (!podeEnviar() || !prof.email) return;
    await enviar(
      prof.email,
      `Seu repasse de ${valor} foi enviado`,
      layout(
        `<p>${primeiroNome(prof.name)}, enviamos por Pix o repasse do serviço de ${dia}.</p>
<p style="font-size:18px">Valor: <strong>${valor}</strong></p>
<p style="font-size:14px;color:#8a8178">O prazo de crédito depende do seu banco.</p>`,
        { texto: "Ver meus ganhos", url: `${env.NEXT_PUBLIC_APP_URL}/profissional/ganhos` },
      ),
      { bookingId: p.bookingId, tipo: "prof_repasse_enviado" },
    );
  } catch (err) {
    console.error("[aviso] repasse falhou", payoutId, err);
  }
}

/**
 * Serviço que saiu da agenda de uma profissional que já tinha aceitado. Sem isto ela só saberia
 * abrindo o painel, e poderia ir até a casa da cliente. Recebe o id dela porque o agendamento
 * pode já estar sem profissional, ou com outra.
 */
export async function avisarServicoRetirado(bookingId: string, professionalId: string, motivo: string): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const [b, p] = await Promise.all([
      db.booking.findUnique({
        where: { id: bookingId },
        select: {
          tipoServico: true,
          data: true,
          inicioMin: true,
          duracaoMinutos: true,
          address: { select: { bairro: true, cidade: true } },
        },
      }),
      db.professionalProfile.findUnique({
        where: { id: professionalId },
        select: { user: { select: { ...CONTATO, email: true } } },
      }),
    ]);
    if (!b || !p) return;
    await enviarModelo(p.user, "prof_servico_retirado", [
      nomeCurto(p.user.name),
      servico(b.tipoServico),
      `${b.address.bairro}, ${b.address.cidade}`,
      formatData(b.data),
      minutosParaHora(b.inicioMin),
      motivo,
    ], [], bookingId);
    await enviar(
      p.user.email,
      `Serviço fora da sua agenda: ${formatData(b.data)}, ${minutosParaHora(b.inicioMin)}`,
      layout(
        `<p>${primeiroNome(p.user.name)}, este serviço saiu da sua agenda. <strong>Não é preciso ir ao endereço.</strong></p>
${tabelaDoServico(b, linha("Motivo", esc(motivo)))}`,
        { texto: "Ver minha agenda", url: painel() },
      ),
      { bookingId, tipo: "prof_servico_retirado" },
    );
  } catch (err) {
    console.error("[aviso] serviço retirado falhou", bookingId, err);
  }
}

const SELECT_CLIENTE = {
  tipoServico: true,
  data: true,
  inicioMin: true,
  duracaoMinutos: true,
  address: { select: { bairro: true, cidade: true } },
  client: { select: { user: { select: { ...CONTATO, email: true } } } },
} as const;

/** `situacao` diz o que acontece com o dinheiro. */
export async function avisarCancelamento(bookingId: string, situacao: string): Promise<void> {
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId }, select: SELECT_CLIENTE });
    if (!b) return;
    const cliente = b.client.user;
    await enviarModelo(
      cliente,
      "cliente_cancelamento",
      [nomeCurto(cliente.name), servico(b.tipoServico), formatData(b.data), situacao],
      [],
      bookingId,
    );

    if (!podeEnviar() || !cliente.email) return;
    await enviar(
      cliente.email,
      `Serviço cancelado: ${formatData(b.data)}`,
      layout(
        `<p>${primeiroNome(cliente.name)}, este serviço foi cancelado.</p>
${tabelaDoServico(b, linha("Situação do valor", esc(situacao)))}
<p style="font-size:14px;color:#8a8178">Ficou com dúvida? Escreva para ${MARCA.contato.email}.</p>`,
        { texto: "Ver no painel", url: `${env.NEXT_PUBLIC_APP_URL}/cliente/agendamentos/${bookingId}` },
      ),
      { bookingId, tipo: "cliente_cancelamento" },
    );
  } catch (err) {
    console.error("[aviso] cancelamento falhou", bookingId, err);
  }
}

/** O admin mudou data, horário, endereço ou valor. Só por e-mail: não há modelo aprovado na Meta. */
export async function avisarAlteracao(bookingId: string, aProfissional: boolean): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const b = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        ...SELECT_CLIENTE,
        valorTotal: true,
        professional: { select: { user: { select: { name: true, email: true } } } },
      },
    });
    if (!b) return;
    const mandar = async (quem: { name: string | null; email: string }, extras: string, url: string) => {
      try {
        await enviar(
          quem.email,
          `Seu serviço foi alterado: ${formatData(b.data)}, ${minutosParaHora(b.inicioMin)}`,
          layout(
            `<p>${primeiroNome(quem.name)}, nossa equipe alterou este serviço. Confira como ele ficou:</p>
${tabelaDoServico(b, extras)}
<p style="font-size:14px;color:#8a8178">Algo não está certo? Escreva para ${MARCA.contato.email}.</p>`,
            { texto: "Ver os detalhes", url: `${env.NEXT_PUBLIC_APP_URL}${url}` },
          ),
          { bookingId, tipo: "servico_alterado" },
        );
      } catch (err) {
        console.error("[aviso] alteração falhou", bookingId, err);
      }
    };
    await mandar(b.client.user, linha("Valor", formatBRL(b.valorTotal)), `/cliente/agendamentos/${bookingId}`);
    if (aProfissional && b.professional) await mandar(b.professional.user, "", `/profissional/servicos/${bookingId}`);
  } catch (err) {
    console.error("[aviso] alteração falhou", bookingId, err);
  }
}

/** Mensalidade da profissional: fatura do próximo mês, véspera do fim do acesso e fim dele. */
export async function avisarRenovacao(assinaturaId: string, momento: "NOVA" | "VESPERA" | "ENCERRADO"): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const a = await db.assinatura.findUnique({
      where: { id: assinaturaId },
      select: {
        valorCentavos: true,
        ativaAte: true,
        professional: { select: { user: { select: { ...CONTATO, email: true } } } },
      },
    });
    if (!a?.ativaAte) return;

    const ate = formatInstante(a.ativaAte);
    await enviarModelo(a.professional.user, "prof_mensalidade_aberta", [
      nomeCurto(a.professional.user.name),
      formatBRL(a.valorCentavos),
      momento === "ENCERRADO" ? `terminou em ${ate}` : `vai até ${ate}`,
    ]);
    const texto = {
      NOVA: {
        assunto: `Sua mensalidade está disponível: pague até ${ate}`,
        corpo: `a fatura do próximo mês do seu plano já está no painel. Seu acesso atual vai até <strong>${ate}</strong>.`,
      },
      VESPERA: {
        assunto: `Seu plano termina ${ate}`,
        corpo: `seu acesso termina em <strong>${ate}</strong> e a mensalidade ainda não foi paga.`,
      },
      ENCERRADO: {
        assunto: "Seu plano terminou: pague para voltar a receber ofertas",
        corpo: `seu acesso terminou em ${ate}. Assim que a mensalidade for paga, você volta a receber ofertas.`,
      },
    }[momento];

    await enviar(
      a.professional.user.email,
      texto.assunto,
      layout(
        `<p>${primeiroNome(a.professional.user.name)}, ${texto.corpo}</p>
<p style="font-size:18px">Valor: <strong>${formatBRL(a.valorCentavos)}</strong></p>
${momento === "ENCERRADO" ? "" : "<p>Pagar antes não encurta o seu mês: o novo período começa quando o atual termina.</p>"}
<p style="font-size:14px;color:#8a8178">Já pagou? Pode ignorar este aviso.</p>`,
        { texto: "Ver a fatura e pagar", url: `${env.NEXT_PUBLIC_APP_URL}/profissional/assinatura` },
      ),
    );
  } catch (err) {
    console.error("[aviso] e-mail de renovação falhou", assinaturaId, momento, err);
  }
}

// --- admins -----------------------------------------------------------------

export type EventoBooking =
  | "AGENDADO"
  | "RECEBIMENTO_CONFIRMADO"
  | "RECUSADO"
  | "CONCLUIDO"
  | "CANCELADO"
  | "SEM_PROFISSIONAL"
  | "ESTORNO_RECUSADO";

const TITULO_EVENTO: Record<EventoBooking, string> = {
  AGENDADO: "Novo agendamento",
  RECEBIMENTO_CONFIRMADO: "Profissional confirmou o recebimento",
  RECUSADO: "Profissional recusou a diária designada",
  CONCLUIDO: "Serviço concluído",
  CANCELADO: "Serviço cancelado",
  SEM_PROFISSIONAL: "Ninguém na fila aceitou",
  ESTORNO_RECUSADO: "Devolução recusada pelo Asaas",
};

/**
 * Avisa todos os admins sobre uma etapa de um agendamento. Um e-mail por etapa, com o
 * estado atual do serviço: é o que permite reagir a uma recusa sem ficar olhando o
 * painel. Mandado para todos os ADMIN de uma vez, não um por um.
 */
/** Uma conversa do atendimento ficou com mensagem por ler. Não leva o texto, só quem escreveu. */
export async function avisarMensagemRecebida(conversaId: string, telefone: string, nomePerfil: string | null): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const cadastro = await db.user.findFirst({ where: { telefone }, select: { name: true } });
    const quem = cadastro?.name?.trim() || nomePerfil || formatTelefone(telefone);
    await enviarAosAdmins("admin_nova_mensagem", [quem], telefone);

    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { email: true } });
    const para = admins.map((a) => a.email).filter(Boolean);
    if (para.length === 0) return;
    await enviar(
      para,
      `Nova mensagem no WhatsApp: ${quem}`,
      layout(`<p><strong>${esc(quem)}</strong> escreveu para o atendimento.</p>`, {
        texto: "Ler e responder",
        url: `${env.NEXT_PUBLIC_APP_URL}/admin/atendimento?c=${conversaId}`,
      }),
    );
  } catch (err) {
    console.error("[aviso] nova mensagem falhou", conversaId, err);
  }
}

export async function avisarAdminsDoBooking(
  bookingId: string,
  evento: EventoBooking,
  detalhe?: string,
): Promise<void> {
  if (!podeEnviar()) return;
  try {
    const b = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        tipoServico: true,
        data: true,
        inicioMin: true,
        duracaoMinutos: true,
        valorTotal: true,
        repasseProfissional: true,
        urgente: true,
        address: { select: { bairro: true, cidade: true } },
        client: { select: { user: { select: { name: true, email: true } } } },
        professional: { select: { user: { select: { name: true } } } },
        payment: { select: { status: true } },
      },
    });
    if (!b) return;

    await enviarAosAdmins("admin_agendamento", [
      TITULO_EVENTO[evento],
      servico(b.tipoServico),
      `${b.address.bairro}, ${b.address.cidade}`,
      `${formatData(b.data)} às ${minutosParaHora(b.inicioMin)}`,
      nomeCurto(b.client.user.name),
      b.professional ? nomeCurto(b.professional.user.name) : "nenhuma",
    ]);

    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { email: true } });
    const para = admins.map((a) => a.email).filter(Boolean);
    if (para.length === 0) return;

    const extras = [
      linha("Status", STATUS_BOOKING[b.status].label),
      linha("Cliente", `${esc(b.client.user.name ?? "—")} (${esc(b.client.user.email)})`),
      linha("Profissional", esc(b.professional?.user.name ?? "— sem profissional —")),
      linha("Valor", `${formatBRL(b.valorTotal)} (repasse ${formatBRL(b.repasseProfissional)})`),
      linha("Pagamento", b.payment ? STATUS_PAGAMENTO[b.payment.status] : "sem cobrança"),
    ].join("\n  ");

    const acao: Partial<Record<EventoBooking, string>> = {
      RECUSADO:
        "o serviço voltou para a fila marcado como urgente e a cliente já pagou. Se ninguém aceitar, remaneje à mão ou cancele com estorno.",
      SEM_PROFISSIONAL:
        "a fila acabou e nenhuma profissional está com este serviço. Designe alguém na tela Aguardando ou fale com a cliente.",
      ESTORNO_RECUSADO: `confira o saldo da conta Asaas — ela precisa ter pelo menos ${formatBRL(b.valorTotal)}. O site tenta de novo de hora em hora, e você pode repetir na hora na tela Aguardando.`,
    };
    const alerta = acao[evento]
      ? `<p style="border-left:3px solid ${COR_URGENTE};padding:4px 0 4px 12px;color:${COR_URGENTE}"><strong>Ação necessária:</strong> ${acao[evento]}</p>`
      : "";

    await enviar(
      para,
      `[${MARCA.nome}] ${TITULO_EVENTO[evento]} — ${b.address.cidade}, ${formatData(b.data)}`,
      layout(
        `<p><strong>${TITULO_EVENTO[evento]}</strong></p>
${detalhe ? `<p>${evento === "ESTORNO_RECUSADO" ? `Motivo: ${esc(detalhe)}` : detalhe}</p>` : ""}
${alerta}
${tabelaDoServico(b, extras)}`,
        { texto: "Abrir no painel", url: painelAdmin() },
      ),
    );
  } catch (err) {
    console.error("[aviso] e-mail para admins falhou", bookingId, evento, err);
  }
}
