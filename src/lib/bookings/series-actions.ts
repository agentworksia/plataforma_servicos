"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { avisarAdminsDoBooking, avisarServicoRetirado } from "@/lib/email/notificacoes";
import { cancelarComPolitica } from "@/lib/bookings/cancelamento";
import { formatDataCurta } from "@/lib/format";
import { avisarCancelamento } from "@/lib/whatsapp/avisos";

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
    select: { id: true, data: true, inicioMin: true, professionalId: true, payment: { select: { id: true, status: true, providerId: true, valor: true } } },
  });

  // Mesmo prazo da diária única: a série não pode ser rota de fuga das 24 h. Cada ocorrência
  // dentro do prazo é cancelada sem estorno; só as que começam depois do prazo são reembolsadas.
  const prazoHoras = await getSettingNumber("PRAZO_CANCELAMENTO_SEM_CUSTO_HORAS", 24);
  let reembolsadas = 0;
  let recusadas = 0;
  for (const b of futuras) {
    const { estorno } = await cancelarComPolitica(b, {
      prazoHoras,
      canceladoPor: "CLIENTE",
      motivo: "Série cancelada pelo cliente",
    });
    if (estorno === "REEMBOLSADO" || estorno === "REEMBOLSO_PROCESSANDO") reembolsadas += 1;
    if (estorno === "REEMBOLSO_RECUSADO") recusadas += 1;
  }

  await db.bookingSeries.update({ where: { id: seriesId }, data: { ativo: false } });

  // Um aviso para a série toda, não um por ocorrência cancelada.
  if (futuras[0]) {
    const semEstorno = futuras.length - reembolsadas - recusadas;
    await avisarAdminsDoBooking(
      futuras[0].id,
      "CANCELADO",
      `Série cancelada pela cliente: ${futuras.length} ${futuras.length === 1 ? "data futura" : "datas futuras"}. ` +
        `${reembolsadas} estornada(s) (canceladas com mais de ${prazoHoras} h de antecedência); ` +
        `${semEstorno} sem estorno (não pagas ou dentro do prazo de ${prazoHoras} h).` +
        (recusadas ? ` <strong>${recusadas} com devolução recusada pelo Asaas</strong>; o site tenta de novo de hora em hora.` : ""),
    );
    // Uma mensagem por profissional, com as datas dela, e não uma por data.
    const porProfissional = Map.groupBy(futuras.filter((b) => b.professionalId), (b) => b.professionalId as string);
    for (const [professionalId, dela] of porProfissional) {
      await avisarServicoRetirado(
        dela[0].id,
        professionalId,
        dela.length === 1
          ? "a cliente encerrou a série"
          : `a cliente encerrou a série, e as suas ${dela.length} datas foram canceladas: ${dela.map((b) => formatDataCurta(b.data)).join(", ")}`,
      );
    }
    const pagas = futuras.filter((b) => b.payment?.status === "PAGO_RETIDO").length;
    await avisarCancelamento(
      futuras[0].id,
      `série encerrada com ${futuras.length} ${futuras.length === 1 ? "data cancelada" : "datas canceladas"}, ` +
        (pagas ? `devolução pedida para ${reembolsadas + recusadas} de ${pagas} já pagas` : "nada foi cobrado"),
    );
  }

  revalidatePath(`/cliente/series/${seriesId}`);
  revalidatePath("/cliente");
  return undefined;
}
