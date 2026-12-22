"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { atribuirProximaDaFila } from "@/lib/matching";
import { passarParaProxima } from "@/lib/matching/serie";
import { criarCobrancaDoAceite } from "@/lib/bookings/cobranca";

export type OfertaState = { erro?: string } | undefined;

async function perfil(): Promise<{ id: string; status: string }> {
  const user = await requireRole("PROFISSIONAL");
  const p = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!p) throw new Error("Perfil de profissional não encontrado.");
  return p;
}

function colide(aIni: number, aFim: number, bIni: number, bFim: number) {
  return aIni < bFim && bIni < aFim;
}

async function aceitarSerie(seriesId: string, professionalId: string) {
  const ocorrencias = await db.booking.findMany({
    where: { seriesId, status: "AGUARDANDO_PROFISSIONAL" },
    select: { id: true, data: true, inicioMin: true, duracaoMinutos: true },
  });
  const agenda = await db.booking.findMany({
    where: { professionalId, status: { in: ["AGENDADO", "EM_ANDAMENTO"] } },
    select: { data: true, inicioMin: true, duracaoMinutos: true },
  });

  await db.bookingSeries.update({ where: { id: seriesId }, data: { titularProfessionalId: professionalId } });

  const aceitas: string[] = [];

  for (const oc of ocorrencias) {
    const ini = oc.inicioMin;
    const fim = oc.inicioMin + oc.duracaoMinutos;
    const conflita = agenda.some(
      (a) => a.data.getTime() === oc.data.getTime() && colide(ini, fim, a.inicioMin, a.inicioMin + a.duracaoMinutos),
    );
    await db.bookingOffer.updateMany({
      where: { bookingId: oc.id, status: "PENDENTE" },
      data: { status: "EXPIRADA", respondidoEm: new Date() },
    });
    if (conflita) {
      await atribuirProximaDaFila(oc.id);
    } else {
      // Reservada para ela, mas NÃO confirmada: `AGENDADO` significa pago, e estas
      // ocorrências só são cobradas perto da data. Marcá-las como agendadas mandava a
      // profissional para a casa da cliente antes de existir cobrança.
      await db.booking.update({
        where: { id: oc.id },
        data: { professionalId, status: "AGUARDANDO_PAGAMENTO" },
      });
      agenda.push({ data: oc.data, inicioMin: oc.inicioMin, duracaoMinutos: oc.duracaoMinutos });
      aceitas.push(oc.id);
    }
  }

  // Numa série só a próxima ocorrência é cobrada agora. As seguintes são cobradas pela
  // rota de cron, perto da data — ninguém paga doze faxinas de uma vez.
  const primeira = aceitas[0];
  if (primeira) await criarCobrancaDoAceite(primeira);
}

export async function aceitarOferta(_prev: OfertaState, formData: FormData): Promise<OfertaState> {
  const offerId = String(formData.get("offerId") ?? "");
  if (!offerId) return { erro: "Oferta inválida." };
  const { id: professionalId, status } = await perfil();
  // Entre criar a oferta e o aceite a conta pode ter sido suspensa/reprovada. A fila só cria
  // oferta para perfil APROVADA, mas a janela da oferta pode atravessar uma suspensão — então
  // reconfere aqui, senão uma conta suspensa por motivo justo pega a diária e vai à casa da cliente.
  if (status !== "APROVADA") {
    return { erro: "Sua conta não está ativa para aceitar serviços no momento. Fale com a plataforma." };
  }

  const oferta = await db.bookingOffer.findFirst({
    where: { id: offerId, professionalId, status: "PENDENTE" },
    select: {
      id: true,
      bookingId: true,
      expiraEm: true,
      abrangeSerie: true,
      booking: { select: { status: true, seriesId: true } },
    },
  });
  if (!oferta) return { erro: "Oferta não encontrada ou já respondida." };
  if (oferta.expiraEm < new Date()) {
    const encerrou = await db.bookingOffer.updateMany({
      where: { id: oferta.id, status: "PENDENTE" },
      data: { status: "EXPIRADA", respondidoEm: new Date() },
    });
    // O cron pode ter encerrado antes e já ter chamado a próxima.
    if (encerrou.count > 0 && oferta.booking.status === "AGUARDANDO_PROFISSIONAL") {
      await passarParaProxima(oferta.bookingId, oferta.abrangeSerie ? oferta.booking.seriesId : null);
    }
    revalidatePath("/profissional");
    return { erro: "Esta oferta expirou." };
  }
  if (oferta.booking.status !== "AGUARDANDO_PROFISSIONAL") {
    return { erro: "Este serviço já foi atribuído a outra pessoa." };
  }

  if (oferta.abrangeSerie && oferta.booking.seriesId) {
    await db.bookingOffer.update({ where: { id: oferta.id }, data: { status: "ACEITA", respondidoEm: new Date() } });
    try {
      await aceitarSerie(oferta.booking.seriesId, professionalId);
    } catch (err) {
      // Antes o erro só ia para o log: a série ficava aceita e sem cobrança, e ninguém
      // ficava sabendo até alguém reparar que o dinheiro não entrou.
      console.error("[oferta] aceite de série sem cobrança", err);
      return { erro: "Não consegui gerar a cobrança desta série. Tente de novo em instantes." };
    }
  } else {
    await db.$transaction([
      db.bookingOffer.update({ where: { id: oferta.id }, data: { status: "ACEITA", respondidoEm: new Date() } }),
      db.booking.update({ where: { id: oferta.bookingId }, data: { professionalId } }),
      db.bookingOffer.updateMany({
        where: { bookingId: oferta.bookingId, status: "PENDENTE", id: { not: oferta.id } },
        data: { status: "EXPIRADA", respondidoEm: new Date() },
      }),
    ]);
    // O status passa a AGUARDANDO_PAGAMENTO (ou AGENDADO, se a cobrança já nascer paga)
    // dentro desta função, junto com a criação da cobrança.
    try {
      await criarCobrancaDoAceite(oferta.bookingId);
    } catch (err) {
      console.error("[oferta] aceite sem cobrança", err);
      // Desfaz o aceite: deixar a profissional achando que o serviço é dela, sem
      // cobrança para a cliente, é pior do que pedir para ela tentar de novo.
      await db.booking.update({ where: { id: oferta.bookingId }, data: { professionalId: null } });
      await db.bookingOffer.update({ where: { id: oferta.id }, data: { status: "PENDENTE", respondidoEm: null } });
      return { erro: "Não consegui gerar a cobrança deste serviço. Tente de novo em instantes." };
    }
  }
  revalidatePath("/profissional");
  return undefined;
}

export async function recusarOferta(_prev: OfertaState, formData: FormData): Promise<OfertaState> {
  const offerId = String(formData.get("offerId") ?? "");
  if (!offerId) return { erro: "Oferta inválida." };
  // Recusar é sempre permitido, mesmo com a conta suspensa — ninguém é obrigado a atender.
  const { id: professionalId } = await perfil();

  const oferta = await db.bookingOffer.findFirst({
    where: { id: offerId, professionalId, status: "PENDENTE" },
    select: { id: true, bookingId: true, abrangeSerie: true, booking: { select: { status: true, seriesId: true } } },
  });
  if (!oferta) return { erro: "Oferta não encontrada ou já respondida." };

  const recusou = await db.bookingOffer.updateMany({
    where: { id: oferta.id, status: "PENDENTE" },
    data: { status: "RECUSADA", respondidoEm: new Date() },
  });
  if (recusou.count > 0 && oferta.booking.status === "AGUARDANDO_PROFISSIONAL") {
    await passarParaProxima(oferta.bookingId, oferta.abrangeSerie ? oferta.booking.seriesId : null);
  }
  revalidatePath("/profissional");
  return undefined;
}
