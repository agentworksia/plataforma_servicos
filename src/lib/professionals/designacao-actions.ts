"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { atribuirProximaDaFila } from "@/lib/matching";
import { avisarAdminsDoBooking } from "@/lib/email/notificacoes";

export type DesignacaoState = { erro?: string; ok?: string } | undefined;

async function perfil(): Promise<{ id: string; status: string }> {
  const user = await requireRole("PROFISSIONAL");
  const p = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, status: true },
  });
  if (!p) throw new Error("Perfil de profissional não encontrado.");
  return p;
}

const EM_ABERTO = ["AGENDADO", "EM_ANDAMENTO", "AGUARDANDO_PAGAMENTO"] as const;

/**
 * Confirmação de recebimento: ela diz que viu o serviço e vai atender. Não muda o status
 * do serviço nem o dinheiro — serve para o admin saber que a diária foi vista, em vez de
 * descobrir no dia que ninguém apareceu.
 */
export async function confirmarRecebimento(
  _prev: DesignacaoState,
  formData: FormData,
): Promise<DesignacaoState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { erro: "Serviço inválido." };
  const { id: professionalId, status } = await perfil();
  if (status !== "APROVADA") {
    return { erro: "Sua conta não está ativa no momento. Fale com a plataforma." };
  }

  const b = await db.booking.findFirst({
    where: { id: bookingId, professionalId },
    select: { status: true, designadoEm: true, recebimentoConfirmadoEm: true },
  });
  if (!b) return { erro: "Serviço não encontrado." };
  if (!b.designadoEm) return { erro: "Este serviço não precisa de confirmação de recebimento." };
  if (b.recebimentoConfirmadoEm) return { erro: "Você já confirmou este serviço." };
  if (!(EM_ABERTO as readonly string[]).includes(b.status)) {
    return { erro: "Este serviço não está mais em aberto." };
  }

  await db.booking.update({
    where: { id: bookingId },
    data: { recebimentoConfirmadoEm: new Date() },
  });

  await avisarAdminsDoBooking(
    bookingId,
    "RECEBIMENTO_CONFIRMADO",
    "A profissional confirmou que recebeu a diária e vai atender.",
  );

  revalidatePath("/profissional");
  revalidatePath(`/profissional/servicos/${bookingId}`);
  return { ok: "Recebimento confirmado. O serviço está na sua lista." };
}

/**
 * Recusa de serviço designado. Não há vínculo de trabalho: ela não é obrigada a aceitar
 * uma diária que não escolheu, e recusar não entra na pontuação dela — o ranking só conta
 * recusa de **oferta**, que é o que ela escolheu não pegar.
 *
 * O pagamento da cliente **não** é mexido: o dinheiro segue retido e o serviço volta à
 * fila marcado como urgente, para quem aceitar entrar no lugar. Quem desfaz a cobrança,
 * se ninguém aceitar, é o admin — e ele é avisado por e-mail na hora.
 */
export async function recusarDesignacao(
  _prev: DesignacaoState,
  formData: FormData,
): Promise<DesignacaoState> {
  const bookingId = String(formData.get("bookingId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300);
  if (!bookingId) return { erro: "Serviço inválido." };
  // Recusar é sempre permitido, mesmo com a conta suspensa.
  const { id: professionalId } = await perfil();

  const b = await db.booking.findFirst({
    where: { id: bookingId, professionalId },
    select: { status: true, designadoEm: true, recusaAte: true, seriesId: true },
  });
  if (!b) return { erro: "Serviço não encontrado." };
  if (!b.designadoEm) {
    return { erro: "Este serviço você mesma aceitou. Para desmarcar, fale com a plataforma." };
  }
  if (!(EM_ABERTO as readonly string[]).includes(b.status)) {
    return { erro: "Este serviço não está mais em aberto." };
  }
  if (!b.recusaAte || b.recusaAte < new Date()) {
    return { erro: "O prazo para recusar já passou. Fale com a plataforma para remanejar." };
  }

  await db.$transaction([
    // A recusa fica registrada como oferta recusada para ela não ser chamada de novo
    // para o mesmo serviço — a fila ignora quem já respondeu.
    db.bookingOffer.upsert({
      where: { bookingId_professionalId: { bookingId, professionalId } },
      create: {
        bookingId,
        professionalId,
        status: "RECUSADA",
        ordemFila: 0,
        expiraEm: new Date(),
        respondidoEm: new Date(),
      },
      update: { status: "RECUSADA", respondidoEm: new Date() },
    }),
    db.booking.update({
      where: { id: bookingId },
      data: {
        professionalId: null,
        status: "AGUARDANDO_PROFISSIONAL",
        urgente: true,
        designadoEm: null,
        recusaAte: null,
        recebimentoConfirmadoEm: null,
      },
    }),
    // Numa série, o titular também sai: ela recusou a data, não dá para manter o resto
    // reservado no nome dela.
    ...(b.seriesId
      ? [db.bookingSeries.updateMany({ where: { id: b.seriesId, titularProfessionalId: professionalId }, data: { titularProfessionalId: null } })]
      : []),
  ]);

  try {
    await atribuirProximaDaFila(bookingId);
  } catch (err) {
    console.error("[designacao] refila após recusa falhou", bookingId, err);
  }

  await avisarAdminsDoBooking(
    bookingId,
    "RECUSADO",
    motivo ? `Motivo informado: ${motivo}` : "A profissional não informou o motivo.",
  );

  revalidatePath("/profissional");
  return { ok: "Recusa registrada. Vamos procurar outra profissional." };
}
