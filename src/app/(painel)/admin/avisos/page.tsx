import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatInstante, formatTelefone } from "@/lib/format";
import { CONTA_BLOQUEADA, LABEL_CANAL, motivoDaFalha, rotuloDoAviso } from "@/lib/avisos/rotulos";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Avisos que não chegaram" };

export default async function AdminAvisosPage() {
  await requireRole("ADMIN");
  const falhas = await db.avisoEnviado.findMany({
    where: { status: "FALHOU", criadoEm: { gt: new Date(new Date().getTime() - 30 * 86_400_000) } },
    orderBy: { criadoEm: "desc" },
    take: 100,
  });
  const destinos = [...new Set(falhas.flatMap((f) => f.destino ?? []))];
  const cadastros = await db.user.findMany({
    where: { OR: [{ telefone: { in: destinos } }, { email: { in: destinos } }] },
    select: { name: true, telefone: true, email: true },
  });
  const nomeDe = (destino: string) => cadastros.find((u) => u.telefone === destino || u.email === destino)?.name;

  return (
    <section>
      <Link href="/admin" className="text-sm text-marinho-700 hover:underline">
        ← Visão geral
      </Link>
      <h1 className="titulo mt-2 text-2xl text-marinho-900">Avisos que não chegaram</h1>
      <p className="mt-1 text-areia-600">
        E-mails e mensagens de WhatsApp que não chegaram nos últimos 30 dias. Eles não são reenviados sozinhos.
      </p>

      {falhas.find((f) => f.canal === "WHATSAPP")?.codigo === CONTA_BLOQUEADA && (
        <p className="mt-6 rounded-xl border border-laranja-200 bg-laranja-50 p-4 text-sm text-laranja-700">
          <strong>A última falha no WhatsApp foi por conta bloqueada.</strong> Veja o motivo e peça a análise na{" "}
          <a
            href="https://business.facebook.com/business-support-home"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline"
          >
            Central de Suporte da Meta
          </a>
          .
        </p>
      )}

      <div className="mt-6">
        {falhas.length === 0 ? (
          <EmptyState titulo="Nenhuma falha de envio" descricao="Quando um aviso não chegar, ele aparece aqui com o motivo." />
        ) : (
          <ul className="divide-y divide-areia-100 rounded-cartao border border-areia-200 bg-white">
            {falhas.map((f) => {
              const nome = f.destino && nomeDe(f.destino);
              return (
                <li key={f.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <p className="font-medium text-areia-900">
                      {rotuloDoAviso(f.tipo)} · {LABEL_CANAL[f.canal]}
                    </p>
                    <p className="numeros text-sm text-areia-600">{formatInstante(f.criadoEm)}</p>
                  </div>
                  <p className="text-sm text-areia-700">
                    {nome && `${nome} · `}
                    <span className="numeros">{f.destino ? (f.canal === "EMAIL" ? f.destino : formatTelefone(f.destino)) : "Destino não informado"}</span>
                  </p>
                  <p className="mt-1 break-words text-sm text-red-700">
                    {motivoDaFalha(f)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
