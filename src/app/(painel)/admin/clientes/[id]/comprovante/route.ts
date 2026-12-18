import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { BUCKET, urlAssinada } from "@/lib/storage";

// Assina na hora do clique, e não ao montar a lista: a lista de clientes teria uma chamada
// ao Storage por linha a cada carregamento, e links de 5 minutos já expirados na tela.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole("ADMIN");
  const { id } = await params;

  const cliente = await db.clientProfile.findUnique({
    where: { id },
    select: { comprovanteResidenciaPath: true },
  });
  if (!cliente?.comprovanteResidenciaPath) {
    return new NextResponse("Comprovante não encontrado.", { status: 404 });
  }

  try {
    const url = await urlAssinada(BUCKET.documentos, cliente.comprovanteResidenciaPath, 60);
    return NextResponse.redirect(url);
  } catch (err) {
    console.error("[admin clientes] falha ao assinar comprovante", err);
    return new NextResponse("Não foi possível abrir o comprovante agora.", { status: 502 });
  }
}
