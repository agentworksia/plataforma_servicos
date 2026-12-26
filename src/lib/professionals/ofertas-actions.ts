"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { aceitar, recusar } from "@/lib/professionals/ofertas";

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

export async function aceitarOferta(_prev: OfertaState, formData: FormData): Promise<OfertaState> {
  const offerId = String(formData.get("offerId") ?? "");
  if (!offerId) return { erro: "Oferta inválida." };
  const resposta = await aceitar(offerId, await perfil());
  revalidatePath("/profissional");
  return resposta;
}

export async function recusarOferta(_prev: OfertaState, formData: FormData): Promise<OfertaState> {
  const offerId = String(formData.get("offerId") ?? "");
  if (!offerId) return { erro: "Oferta inválida." };
  const resposta = await recusar(offerId, await perfil());
  revalidatePath("/profissional");
  return resposta;
}
