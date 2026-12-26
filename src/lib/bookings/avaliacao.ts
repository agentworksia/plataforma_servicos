import "server-only";
import { db } from "@/lib/db";

/** Avaliação da cliente, pelo painel ou pelos botões do WhatsApp. Uma por serviço. */
export async function avaliar(
  bookingId: string,
  clientId: string,
  nota: number,
  comentario?: string,
): Promise<{ erro: string } | { reviewId: string }> {
  const b = await db.booking.findFirst({
    where: { id: bookingId, clientId },
    select: { status: true, professionalId: true },
  });
  if (!b || b.status !== "CONCLUIDO" || !b.professionalId) return { erro: "Só é possível avaliar um serviço concluído." };

  // `skipDuplicates` porque dois toques seguidos no botão chegam quase juntos.
  const { count } = await db.review.createMany({
    data: { bookingId, professionalId: b.professionalId, clientId, nota, comentario: comentario ?? null },
    skipDuplicates: true,
  });
  if (count === 0) return { erro: "Este serviço já foi avaliado." };
  const { id } = await db.review.findUniqueOrThrow({ where: { bookingId }, select: { id: true } });
  return { reviewId: id };
}
