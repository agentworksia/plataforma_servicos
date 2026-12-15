"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { avisarAdminsDoBooking } from "@/lib/email/notificacoes";
import { cancelarComPolitica } from "@/lib/bookings/cancelamento";

export type SerieState = { erro?: string } | undefined;

/** Cancela as ocorrências futuras de uma série e reembolsa os pagamentos retidos. */
export async function cancelarSerie(_prev: SerieState, formData: FormData): Promise<SerieState> {
  const user = await requireRole("CLIENTE");
  const cliente = await db.clientProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  const seriesId = String(formData.get("seriesId") ?? "");
  if (!seriesId) return { erro: "Série inválida." };

  const serie = await db.bookingSeries.findFirst({ where: { id: seriesId, clientId: cliente?.id }, select: { id: true } });
  if (!serie) return { erro: "Série não encontrada." };

  const hoje = new Date();
  hoje.setUTCHours(0, 0, 0, 0);

  const futuras = await db.booking.findMany({
    where: {
      seriesId,
      data: { gte: hoje },
      status: { in: ["AGUARDANDO_PROFISSIONAL", "AGENDADO"] },
    },
    select: { id: true, data: true, inicioMin: true, payment: { select: { id: true, status: true, providerId: true, valor: true } } },
  });

  // Mesmo prazo da diária única: a série não pode ser rota de fuga das 24 h. Cada ocorrência
  // dentro do prazo é cancelada sem estorno; só as que começam depois do prazo são reembolsadas.
  const prazoHoras = await getSettingNumber("PRAZO_CANCELAMENTO_SEM_CUSTO_HORAS", 24);
  let reembolsadas = 0;
  for (const b of futuras) {
    const { semCusto } = await cancelarComPolitica(b, {
      prazoHoras,
      canceladoPor: "CLIENTE",
      motivo: "Série cancelada pelo cliente",
    });
    if (semCusto && b.payment?.status === "PAGO_RETIDO") reembolsadas += 1;
  }

  await db.bookingSeries.update({ where: { id: seriesId }, data: { ativo: false } });

  // Um aviso para a série toda, não um por ocorrência cancelada.
  if (futuras[0]) {
    const semEstorno = futuras.length - reembolsadas;
    await avisarAdminsDoBooking(
      futuras[0].id,
      "CANCELADO",
      `Série cancelada pela cliente: ${futuras.length} ${futuras.length === 1 ? "data futura" : "datas futuras"}. ` +
        `${reembolsadas} estornada(s) (canceladas com mais de ${prazoHoras} h de antecedência); ` +
        `${semEstorno} sem estorno (em cima da hora, dentro do prazo de ${prazoHoras} h).`,
    );
  }

  revalidatePath(`/cliente/series/${seriesId}`);
  revalidatePath("/cliente");
  return undefined;
}
