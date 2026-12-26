import "server-only";
import { db } from "@/lib/db";
import { estornarPagamento, type ResultadoEstorno } from "@/lib/bookings/estorno";
import { instanteDoServico } from "@/lib/format";

/** Até quantas horas antes do serviço a cliente cancela sozinha. O reembolso tem prazo próprio. */
export const HORAS_MINIMAS_PARA_CANCELAR = 12;

export function situacaoDoCancelamento(data: Date, inicioMin: number, prazoSemCustoHoras: number, agora = new Date()) {
  const inicio = instanteDoServico(data, inicioMin).getTime();
  const limite = new Date(inicio - HORAS_MINIMAS_PARA_CANCELAR * 3_600_000);
  const limiteSemCusto = new Date(inicio - prazoSemCustoHoras * 3_600_000);
  return { limite, limiteSemCusto, aberto: agora < limite, semCusto: agora < limiteSemCusto };
}

export type PagamentoParaCancelar = {
  id: string;
  status: string;
  providerId: string | null;
  valor: number;
};

export type BookingParaCancelar = {
  id: string;
  data: Date;
  inicioMin: number;
  payment: PagamentoParaCancelar | null;
};

/**
 * Cancela uma ocorrência aplicando o prazo de cancelamento sem custo.
 *
 * Só reembolsa o pagamento retido quando o serviço começa **depois** do prazo; dentro do
 * prazo, cancela sem estorno. É a mesma regra para a diária única e para cada ocorrência de
 * uma série — por isso vive aqui, e não duplicada em dois lugares que podem divergir (a série
 * reembolsava tudo sem olhar o prazo, virando rota de fuga das 24 h que a diária cobra).
 *
 * O início do serviço vem de `instanteDoServico`: somar `data` (date-only ao meio-dia UTC) com
 * `inicioMin` (hora de Brasília) erra 12 h e afrouxa a janela.
 *
 * O cancelamento vale mesmo que o provedor recuse a devolução: `estorno` diz o que aconteceu,
 * e a recusa é tentada de novo pelo cron.
 *
 * Não envia e-mail nem revalida rota — quem chama faz isso.
 */
export async function cancelarComPolitica(
  booking: BookingParaCancelar,
  opts: { prazoHoras: number; motivo?: string; canceladoPor?: string },
): Promise<{ semCusto: boolean; estorno: ResultadoEstorno | null }> {
  const inicioServico = instanteDoServico(booking.data, booking.inicioMin).getTime();
  const semCusto = inicioServico - Date.now() > opts.prazoHoras * 3_600_000;

  const estorno =
    semCusto && booking.payment?.status === "PAGO_RETIDO" ? await estornarPagamento(booking.payment.id) : null;

  await db.booking.update({
    where: { id: booking.id },
    data: {
      status: "CANCELADO",
      canceladoEm: new Date(),
      canceladoPor: opts.canceladoPor ?? "CLIENTE",
      motivoCancelamento:
        opts.motivo ??
        (semCusto ? "Cancelado pelo cliente (sem custo)" : "Cancelado pelo cliente (fora do prazo)"),
    },
  });
  await db.bookingOffer.updateMany({
    where: { bookingId: booking.id, status: "PENDENTE" },
    data: { status: "EXPIRADA", respondidoEm: new Date() },
  });

  return { semCusto, estorno };
}
