"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { cancelarPlano, contratarPlano, metodoAceito, PLANOS, trocarMetodoDaMensalidade } from "@/lib/assinaturas";

export type AssinaturaState =
  | { erro?: string; ok?: string; checkoutUrl?: string; pixCopiaCola?: string }
  | undefined;

const escolhaSchema = z.object({
  plano: z.enum(["MENSAL", "ANUAL"]),
  metodo: z.enum(["PIX", "CARTAO"]),
  parcelamento: z.enum(["PARCELADO", "AVISTA"]).default("PARCELADO"),
});

async function perfilId(): Promise<string> {
  const user = await requireRole("PROFISSIONAL");
  const p = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  if (!p) throw new Error("Perfil de profissional não encontrado.");
  return p.id;
}

export async function assinarPlano(
  _prev: AssinaturaState,
  formData: FormData,
): Promise<AssinaturaState> {
  const professionalId = await perfilId();
  const parsed = escolhaSchema.safeParse({
    plano: formData.get("plano"),
    metodo: formData.get("metodo"),
    parcelamento: formData.get("parcelamento") ?? undefined,
  });
  if (!parsed.success) return { erro: "Escolha um plano e uma forma de pagamento." };

  const { plano, metodo, parcelamento } = parsed.data;
  if (!metodoAceito(plano, metodo)) {
    return { erro: `O plano ${PLANOS[plano].nome} é pago só no cartão de crédito.` };
  }

  let cobranca: { checkoutUrl?: string; pixCopiaCola?: string };
  try {
    cobranca = await contratarPlano(professionalId, plano, metodo, parcelamento === "AVISTA");
  } catch (err) {
    console.error("[assinatura] contratação falhou", err);
    return { erro: "Não consegui gerar a cobrança agora. Tente de novo em instantes." };
  }

  revalidatePath("/profissional/assinatura");
  revalidatePath("/profissional");
  // Devolve o link junto: no celular o cartão "Situação", que mostra a cobrança em aberto,
  // fica duas rolagens acima de quem acabou de apertar o botão.
  return {
    ok: "Cobrança gerada. Conclua o pagamento para liberar as ofertas.",
    checkoutUrl: cobranca.checkoutUrl,
    pixCopiaCola: cobranca.pixCopiaCola,
  };
}

export async function trocarFormaDaMensalidade(
  _prev: AssinaturaState,
  formData: FormData,
): Promise<AssinaturaState> {
  const professionalId = await perfilId();
  const metodo = escolhaSchema.shape.metodo.safeParse(formData.get("metodo"));
  if (!metodo.success) return { erro: "Escolha uma forma de pagamento." };
  try {
    await trocarMetodoDaMensalidade(professionalId, metodo.data);
  } catch (err) {
    console.error("[assinatura] troca da forma de pagamento falhou", err);
    return { erro: "Não consegui trocar a forma de pagamento agora. Se você acabou de pagar, aguarde a confirmação." };
  }
  revalidatePath("/profissional/assinatura");
  revalidatePath("/profissional");
  return { ok: "Forma de pagamento trocada." };
}

export async function cancelarAssinatura(
  _prev: AssinaturaState,
  _formData: FormData,
): Promise<AssinaturaState> {
  const professionalId = await perfilId();
  await cancelarPlano(professionalId);
  revalidatePath("/profissional/assinatura");
  revalidatePath("/profissional");
  return { ok: "Plano cancelado. Você continua recebendo ofertas até o fim do período já pago." };
}
