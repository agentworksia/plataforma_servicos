import "server-only";
import { db } from "@/lib/db";
import { avaliar } from "@/lib/bookings/avaliacao";
import { aceitar, recusar } from "@/lib/professionals/ofertas";
import { celularLocal, primeiraVez } from "./index";

/**
 * Botões tocados e observação da avaliação. O conteúdo do botão é o que nós mesmos enviamos, mas
 * o celular de quem tocou ainda precisa ser o da dona da oferta ou do serviço.
 * Devolve o texto da resposta, ou `null` se não era um botão nosso.
 */
export async function responderBotao(celular: string, conteudo: string): Promise<string | null> {
  const [tipo, id, valor] = conteudo.split(":");
  if (!id || !valor) return null;

  if (tipo === "oferta") {
    const oferta = await db.bookingOffer.findUnique({
      where: { id },
      select: { professional: { select: { id: true, status: true, user: { select: { telefone: true } } } } },
    });
    if (!oferta || celularLocal(oferta.professional.user.telefone ?? "") !== celular) return "Não encontramos esta oferta.";
    const sim = valor === "sim";
    const r = await (sim ? aceitar : recusar)(id, oferta.professional);
    if (r?.erro) return r.erro;
    return sim
      ? "Pronto, a diária está reservada para você! Avisamos por aqui assim que o pagamento da cliente for confirmado, com o endereço completo."
      : "Tudo certo, você recusou esta diária. Ela vai para outra profissional.";
  }

  if (tipo === "nota") {
    const nota = Number(valor);
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) return null;
    const b = await db.booking.findUnique({
      where: { id },
      select: { client: { select: { id: true, user: { select: { telefone: true } } } } },
    });
    if (!b || celularLocal(b.client.user.telefone ?? "") !== celular) return "Não encontramos este serviço.";
    const r = await avaliar(id, b.client.id, nota);
    if ("erro" in r) return r.erro;
    await primeiraVez(`observacao:${r.reviewId}`, "AGUARDA_OBSERVACAO");
    return "Obrigado, sua nota foi registrada! Se quiser deixar uma observação ou sugestão, escreva em uma única mensagem nas próximas 24 horas. Ela aparece junto com a avaliação, também para a profissional. Se não quiser, não precisa responder.";
  }
  return null;
}

/** Texto livre só vira observação de quem acabou de dar nota por aqui, e uma vez só. */
export async function guardarObservacao(celular: string, texto: string): Promise<boolean> {
  const comentario = texto.trim().slice(0, 500);
  if (!comentario) return false;
  const abertas = await db.webhookEvento.findMany({
    where: { provider: "whatsapp", tipo: "AGUARDA_OBSERVACAO", recebidoEm: { gt: new Date(Date.now() - 86_400_000) } },
    orderBy: { recebidoEm: "desc" },
    select: { eventoId: true },
  });
  const review = await db.review.findFirst({
    where: {
      id: { in: abertas.map((a) => a.eventoId.slice("observacao:".length)) },
      comentario: null,
      client: { user: { telefone: celular } },
    },
    orderBy: { criadoEm: "desc" },
    select: { id: true },
  });
  if (!review) return false;
  const { count } = await db.review.updateMany({ where: { id: review.id, comentario: null }, data: { comentario } });
  return count > 0;
}
