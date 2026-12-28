import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { MARCA } from "@/lib/marca";
import { enviarAosAdmins, enviarModelo } from "@/lib/whatsapp";
import { CONTATO, nomeCurto, servico } from "@/lib/whatsapp/avisos";
import { LABEL_METODO, LABEL_SERVICO, STATUS_BOOKING, STATUS_PAGAMENTO } from "@/lib/bookings/display";
import { formatBRL, formatData, formatDuracao, formatInstante, formatTelefone, minutosParaHora } from "@/lib/format";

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

async function enviar(para: string | string[], assunto: string, html: string) {
  const { enviarEmail } = await import("@/lib/email");
  await enviarEmail({ para, assunto, html });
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
    ], [`oferta:${offerId}:sim`, `oferta:${offerId}:nao`]);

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
      ]);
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
    if (nova) await enviarModelo(cliente, "cliente_pagar_servico", [...comuns, formatBRL(b.valorTotal), prazo]);
    else await enviarModelo(cliente, "cliente_prazo_acabando", [...comuns, prazo]);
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
    );
  } catch (err) {
    console.error("[aviso] e-mail de cobrança falhou", bookingId, momento, err);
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
    ]);
    await enviar(
      p.user.email,
      `Serviço fora da sua agenda: ${formatData(b.data)}, ${minutosParaHora(b.inicioMin)}`,
      layout(
        `<p>${primeiroNome(p.user.name)}, este serviço saiu da sua agenda. <strong>Não é preciso ir ao endereço.</strong></p>
${tabelaDoServico(b, linha("Motivo", esc(motivo)))}`,
        { texto: "Ver minha agenda", url: painel() },
      ),
    );
  } catch (err) {
    console.error("[aviso] serviço retirado falhou", bookingId, err);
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
      layout(`<p><strong>${esc(quem)}</strong> escreveu para o atendimento. O WhatsApp aceita resposta por 24 horas.</p>`, {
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
