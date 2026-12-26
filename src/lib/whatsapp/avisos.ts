import "server-only";
import { db } from "@/lib/db";
import { LABEL_SERVICO } from "@/lib/bookings/display";
import type { ResultadoEstorno } from "@/lib/bookings/estorno";
import { formatBRL, formatData, formatEndereco, hojeEmBrasilia, minutosAgoraEmBrasilia, minutosParaHora } from "@/lib/format";
import { configurado, enviarModelo, primeiraVez } from "./index";

/**
 * Avisos que só existem no WhatsApp. Cobrança, oferta e designação têm e-mail e saem juntos em
 * lib/email/notificacoes.ts. Nenhuma função aqui lança.
 */

export const CONTATO = { name: true, telefone: true, whatsappRecusadoEm: true } as const;

export const nomeCurto = (nome: string | null | undefined) => (nome ?? "").trim().split(/\s+/)[0] || "tudo bem";
export const servico = (tipo: string) => LABEL_SERVICO[tipo] ?? "Serviço";

async function semLancar(aviso: string, fn: () => Promise<void>): Promise<void> {
  if (!configurado()) return;
  try {
    await fn();
  } catch (err) {
    console.error("[whatsapp] aviso falhou", aviso, err);
  }
}

function buscar(bookingId: string) {
  return db.booking.findUnique({
    where: { id: bookingId },
    select: {
      tipoServico: true,
      data: true,
      inicioMin: true,
      duracaoMinutos: true,
      address: {
        select: { logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, uf: true, cep: true, referencia: true },
      },
      client: { select: { user: { select: CONTATO } } },
      professional: { select: { user: { select: CONTATO } } },
    },
  });
}

type Servico = NonNullable<Awaited<ReturnType<typeof buscar>>>;

/** Único aviso com o endereço completo: só sai com o serviço aceito e pago. */
async function confirmarParaProfissional(b: Servico): Promise<void> {
  if (!b.professional) return;
  const prof = b.professional.user;
  await enviarModelo(prof, "prof_servico_confirmado", [
    nomeCurto(prof.name),
    servico(b.tipoServico),
    formatData(b.data),
    `${minutosParaHora(b.inicioMin)} às ${minutosParaHora(b.inicioMin + b.duracaoMinutos)}`,
    formatEndereco(b.address) + (b.address.referencia ? ` (${b.address.referencia})` : ""),
    nomeCurto(b.client.user.name),
  ]);
}

/** Serviço já pago que mudou de profissional: a nova também precisa do endereço. */
export function avisarNovaProfissional(bookingId: string): Promise<void> {
  return semLancar("nova profissional", async () => {
    const b = await buscar(bookingId);
    if (b) await confirmarParaProfissional(b);
  });
}

export function avisarPagamentoConfirmado(bookingId: string): Promise<void> {
  return semLancar("pagamento", async () => {
    const b = await buscar(bookingId);
    if (!b?.professional) return;
    const cliente = b.client.user;
    const prof = b.professional.user;
    const dia = formatData(b.data);
    await Promise.all([
      enviarModelo(cliente, "cliente_pagamento_confirmado", [
        nomeCurto(cliente.name), nomeCurto(prof.name), dia, minutosParaHora(b.inicioMin),
      ]),
      confirmarParaProfissional(b),
    ]);
  });
}

export function avisarConclusao(bookingId: string): Promise<void> {
  return semLancar("conclusão", async () => {
    const b = await buscar(bookingId);
    if (!b?.professional) return;
    const cliente = b.client.user;
    await enviarModelo(cliente, "cliente_servico_concluido", [
      nomeCurto(cliente.name), servico(b.tipoServico), nomeCurto(b.professional.user.name),
    ], [5, 4, 3, 2, 1].map((nota) => `nota:${bookingId}:${nota}`));
  });
}

export function avisarCancelamento(bookingId: string, situacaoDoValor: string): Promise<void> {
  return semLancar("cancelamento", async () => {
    const b = await buscar(bookingId);
    if (!b) return;
    const cliente = b.client.user;
    await enviarModelo(cliente, "cliente_cancelamento", [
      nomeCurto(cliente.name), servico(b.tipoServico), formatData(b.data), situacaoDoValor,
    ]);
  });
}

export function situacaoDoValor(pago: boolean, estorno: ResultadoEstorno | null): string {
  if (!pago) return "nada foi cobrado";
  if (estorno === "REEMBOLSADO") return "devolvido";
  if (estorno) return "devolução em andamento";
  return "sem devolução, por ter sido cancelado fora do prazo";
}

export function avisarAprovacao(professionalId: string): Promise<void> {
  return semLancar("aprovação", async () => {
    const p = await db.professionalProfile.findUnique({
      where: { id: professionalId },
      select: { user: { select: CONTATO } },
    });
    if (p) await enviarModelo(p.user, "prof_cadastro_aprovado", [nomeCurto(p.user.name)]);
  });
}

/** Só com o Pix confirmado pelo banco. A marca evita repetir se duas telas confirmarem juntas. */
export function avisarRepasse(payoutId: string): Promise<void> {
  return semLancar("repasse", async () => {
    const p = await db.payout.findUnique({
      where: { id: payoutId },
      select: { valor: true, booking: { select: { data: true } }, professional: { select: { user: { select: CONTATO } } } },
    });
    if (!p || !(await primeiraVez(`repasse:${payoutId}`, "AVISO"))) return;
    const prof = p.professional.user;
    await enviarModelo(prof, "prof_repasse_enviado", [nomeCurto(prof.name), formatBRL(p.valor), formatData(p.booking.data)]);
  });
}

/** Lembrete à cliente na véspera, a partir das 9 h e até as 20 h. Chamado pelo cron. */
export async function lembrarVespera(): Promise<number> {
  const minutos = minutosAgoraEmBrasilia();
  if (!configurado() || minutos < 9 * 60 || minutos >= 20 * 60) return 0;
  const amanha = new Date(hojeEmBrasilia().getTime() + 86_400_000);
  const lista = await db.booking.findMany({
    where: { status: "AGENDADO", data: amanha, professionalId: { not: null } },
    select: {
      id: true,
      tipoServico: true,
      inicioMin: true,
      data: true,
      client: { select: { user: { select: CONTATO } } },
      professional: { select: { user: { select: { name: true } } } },
    },
  });
  let enviados = 0;
  for (const b of lista) {
    if (!(await primeiraVez(`vespera:${b.id}:${b.data.toISOString().slice(0, 10)}`, "AVISO"))) continue;
    const cliente = b.client.user;
    await enviarModelo(cliente, "cliente_lembrete_vespera", [
      nomeCurto(cliente.name), servico(b.tipoServico), minutosParaHora(b.inicioMin), nomeCurto(b.professional?.user.name),
    ]);
    enviados++;
  }
  return enviados;
}
