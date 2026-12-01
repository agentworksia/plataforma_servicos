import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { MARCA } from "@/lib/marca";
import { LABEL_SERVICO } from "@/lib/bookings/display";
import { formatBRL, formatData, formatDuracao, formatInstante, minutosParaHora } from "@/lib/format";

/**
 * Avisos por e-mail para a profissional. Nada aqui pode derrubar o fluxo que o chamou:
 * uma oferta criada e um e-mail que falhou ainda é uma oferta válida — ela aparece no
 * painel. Então toda função engole o erro e só registra no log.
 *
 * O motivo de existir: a oferta nascia só no banco e aparecia no painel, e mais nada.
 * Quem não estava com o site aberto não ficava sabendo — um serviço chegou para a Bruna
 * e ela só descobriu porque perguntou.
 */

const COR_MARCA = "#14355c";

function layout(corpo: string, acao: { texto: string; url: string }): string {
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;color:#2b2724;line-height:1.6">
  ${corpo}
  <p style="margin:28px 0 8px">
    <a href="${acao.url}" style="display:inline-block;background:${COR_MARCA};color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${acao.texto}</a>
  </p>
  <p style="margin-top:28px;font-size:13px;color:#8a8178">${MARCA.nome} — ${MARCA.regiaoCurta}</p>
</div>`;
}

function linhasDoServico(b: {
  tipoServico: string;
  data: Date;
  inicioMin: number;
  duracaoMinutos: number;
  address: { bairro: string; cidade: string };
}): string {
  const fim = minutosParaHora(b.inicioMin + b.duracaoMinutos);
  return `<table style="margin:18px 0;border-collapse:collapse;font-size:15px">
  <tr><td style="padding:3px 16px 3px 0;color:#8a8178">Serviço</td><td><strong>${LABEL_SERVICO[b.tipoServico] ?? "Serviço"}</strong></td></tr>
  <tr><td style="padding:3px 16px 3px 0;color:#8a8178">Quando</td><td>${formatData(b.data)}, ${minutosParaHora(b.inicioMin)} às ${fim} (${formatDuracao(b.duracaoMinutos)})</td></tr>
  <tr><td style="padding:3px 16px 3px 0;color:#8a8178">Onde</td><td>${b.address.bairro}, ${b.address.cidade}</td></tr>
</table>`;
}

function podeEnviar(): boolean {
  return !!env.RESEND_API_KEY && !!env.EMAIL_FROM;
}

const painel = () => `${env.NEXT_PUBLIC_APP_URL}/profissional`;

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
        professional: { select: { user: { select: { name: true, email: true } } } },
        booking: {
          select: {
            tipoServico: true,
            data: true,
            inicioMin: true,
            duracaoMinutos: true,
            repasseProfissional: true,
            address: { select: { bairro: true, cidade: true } },
          },
        },
      },
    });
    if (!oferta?.professional.user.email) return;

    const primeiroNome = (oferta.professional.user.name ?? "").trim().split(/\s+/)[0] || "Olá";
    const serie = oferta.abrangeSerie
      ? `<p>Esta oferta é da <strong>série inteira</strong>: aceitando, as próximas datas também ficam reservadas para você.</p>`
      : "";

    const { enviarEmail } = await import("@/lib/email");
    await enviarEmail({
      para: oferta.professional.user.email,
      assunto: `Nova diária para você em ${oferta.booking.address.cidade} — quer pegar?`,
      html: layout(
        `<p>${primeiroNome}, apareceu uma diária para você. Quer pegar?</p>
${linhasDoServico(oferta.booking)}
<p style="font-size:18px">Você recebe <strong>${formatBRL(oferta.booking.repasseProfissional)}</strong> por este serviço.</p>
${serie}
<p>Responda até <strong>${formatInstante(oferta.expiraEm)}</strong>. Depois desse prazo a diária é oferecida para a próxima da fila.</p>`,
        { texto: "Aceitar ou recusar", url: painel() },
      ),
    });
  } catch (err) {
    console.error("[aviso] e-mail de oferta falhou", offerId, err);
  }
}

/**
 * Serviço que o admin atribuiu à mão. Aqui não há o que aceitar — o serviço já é dela e
 * a cliente já foi cobrada —, então o e-mail informa em vez de perguntar. Se ela não
 * puder, o caminho é avisar a plataforma: cancelar depois de a cliente pagar exige
 * estorno, e isso o admin faz.
 */
export async function avisarServicoAtribuido(bookingId: string): Promise<void> {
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
        address: { select: { bairro: true, cidade: true } },
        professional: { select: { user: { select: { name: true, email: true } } } },
      },
    });
    if (!b?.professional?.user.email) return;

    const primeiroNome = (b.professional.user.name ?? "").trim().split(/\s+/)[0] || "Olá";

    const { enviarEmail } = await import("@/lib/email");
    await enviarEmail({
      para: b.professional.user.email,
      assunto: `Você tem uma diária marcada em ${b.address.cidade} — ${formatData(b.data)}`,
      html: layout(
        `<p>${primeiroNome}, este serviço foi reservado para você.</p>
${linhasDoServico(b)}
<p style="font-size:18px">Você recebe <strong>${formatBRL(b.repasseProfissional)}</strong> por este serviço.</p>
<p>O endereço completo e o contato da cliente estão no painel. Se você não puder atender esta data, nos avise o quanto antes para encontrarmos outra profissional.</p>`,
        { texto: "Ver o serviço no painel", url: painel() },
      ),
    });
  } catch (err) {
    console.error("[aviso] e-mail de atribuição falhou", bookingId, err);
  }
}
