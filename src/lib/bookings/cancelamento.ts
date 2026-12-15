import "server-only";
import { db } from "@/lib/db";
import { payments } from "@/lib/payments";
import { instanteDoServico } from "@/lib/format";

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
 * Não envia e-mail nem revalida rota — quem chama faz isso.
 */
export async function cancelarComPolitica(
  booking: BookingParaCancelar,
  opts: { prazoHoras: number; motivo?: string; canceladoPor?: string },
): Promise<{ semCusto: boolean }> {
  const inicioServico = instanteDoServico(booking.data, booking.inicioMin).getTime();
  const semCusto = inicioServico - Date.now() > opts.prazoHoras * 3_600_000;

  if (semCusto && booking.payment && booking.payment.status === "PAGO_RETIDO") {
    try {
      if (booking.payment.providerId) await payments.reembolsar(booking.payment.providerId);
    } catch (err) {
      console.error("[cancelamento] reembolso falhou", booking.id, err);
    }
    await db.payment.update({
      where: { id: booking.payment.id },
      data: {
        status: "REEMBOLSADO",
        reembolsadoEm: new Date(),
        valorReembolsado: booking.payment.valor,
      },
    });
  }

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

  return { semCusto };
}
