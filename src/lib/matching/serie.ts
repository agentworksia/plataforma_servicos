import "server-only";
import { db } from "@/lib/db";
import { getSettingNumber } from "@/lib/settings";
import { atribuirProximaDaFila, montarFilaDeOfertas } from "@/lib/matching";
import { avisarAdminsDoBooking, avisarOfertaNova } from "@/lib/email/notificacoes";
import { instanteDoServico } from "@/lib/format";

/**
 * Tenta ofertar a série inteira ao melhor da fila (avaliada na primeira ocorrência).
 * Devolve se alguma oferta saiu. Se ninguém for elegível para o conjunto, cai no matching individual por ocorrência.
 */
export async function atribuirSerie(seriesId: string): Promise<boolean> {
  const serie = await db.bookingSeries.findUnique({
    where: { id: seriesId },
    select: { bookings: { where: { status: "AGUARDANDO_PROFISSIONAL" }, orderBy: { data: "asc" }, select: { id: true } } },
  });
  if (!serie || serie.bookings.length === 0) return false;

  const primeira = serie.bookings[0].id;
  const fila = await montarFilaDeOfertas(primeira);

  if (fila.length === 0) {
    let alguma = false;
    for (const b of serie.bookings) {
      if ((await atribuirProximaDaFila(b.id)).status === "OFERTA_ENVIADA") alguma = true;
    }
    return alguma;
  }

  const prazoMin = await getSettingNumber("PRAZO_OFERTA_MINUTOS", 60);
  const offer = await db.bookingOffer.create({
    data: {
      bookingId: primeira,
      professionalId: fila[0],
      status: "PENDENTE",
      abrangeSerie: true,
      ordemFila: 0,
      expiraEm: new Date(Date.now() + prazoMin * 60_000),
    },
  });
  await avisarOfertaNova(offer.id);
  return true;
}

/**
 * Oferece o serviço à próxima da fila e, se não houver ninguém, avisa os admins — sem o aviso
 * o serviço ficaria parado até alguém abrir o painel. Oferta de série segue como série: passar
 * só a primeira data deixaria as outras sem oferta nenhuma.
 */
export async function passarParaProxima(bookingId: string, daSerie?: string | null): Promise<void> {
  const enviada = daSerie
    ? await atribuirSerie(daSerie)
    : (await atribuirProximaDaFila(bookingId)).status === "OFERTA_ENVIADA";
  if (!enviada) await avisarAdminsDoBooking(bookingId, "SEM_PROFISSIONAL");
}

/** Encerra as ofertas que passaram do prazo sem resposta e chama a próxima. Roda no cron. */
export async function passarOfertasVencidas(): Promise<number> {
  const vencidas = await db.bookingOffer.findMany({
    where: { status: "PENDENTE", expiraEm: { lt: new Date() } },
    select: {
      id: true,
      bookingId: true,
      abrangeSerie: true,
      booking: { select: { status: true, seriesId: true, data: true, inicioMin: true } },
    },
    take: 100,
  });

  let passadas = 0;
  for (const o of vencidas) {
    // A profissional pode ter clicado neste instante; só segue quem de fato encerrou a oferta.
    const encerrou = await db.bookingOffer.updateMany({
      where: { id: o.id, status: "PENDENTE" },
      data: { status: "EXPIRADA", respondidoEm: new Date() },
    });
    if (encerrou.count === 0 || o.booking.status !== "AGUARDANDO_PROFISSIONAL") continue;
    // Serviço que já teria começado não se oferece a mais ninguém.
    if (instanteDoServico(o.booking.data, o.booking.inicioMin) <= new Date()) continue;
    try {
      await passarParaProxima(o.bookingId, o.abrangeSerie ? o.booking.seriesId : null);
      passadas++;
    } catch (err) {
      console.error("[fila] não consegui chamar a próxima", o.bookingId, err);
    }
  }
  return passadas;
}
