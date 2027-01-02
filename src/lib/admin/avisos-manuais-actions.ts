"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { SELECT_GESTAO } from "@/lib/admin/gestao";
import { registrarAviso } from "@/lib/avisos/registro";
import { avisosManuais } from "@/lib/whatsapp/manual";

/** Anota que alguém abriu a conversa com o texto pronto. Se a mensagem foi enviada, só a pessoa sabe. */
export async function anotarAvisoManual(bookingId: string, tipo: string): Promise<void> {
  const admin = await requireRole("ADMIN");
  const b = await db.booking.findUnique({ where: { id: String(bookingId) }, select: SELECT_GESTAO });
  const aviso = b && avisosManuais(b).find((a) => a.tipo === tipo);
  if (!aviso) return;
  await registrarAviso({
    bookingId: b.id,
    canal: "WHATSAPP",
    tipo: aviso.tipo,
    destino: aviso.destino,
    status: "ENVIADA",
    motivo: `aberto por ${admin.name ?? admin.email ?? "alguém da equipe"}`,
  });
  revalidatePath("/admin", "layout");
}
