import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getSettingNumber } from "@/lib/settings";
import { ComoRecebo } from "./como-recebo";
import { formatData, formatBRL } from "@/lib/format";
import { STATUS_PAYOUT } from "@/lib/bookings/display";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Ganhos" };

export default async function GanhosPage() {
  const user = await requireRole("PROFISSIONAL");
  const perfil = await db.professionalProfile.findUnique({
    where: { userId: user.id },
    select: { id: true, repassePixChave: true },
  });
  const payouts = perfil
    ? await db.payout.findMany({
        where: { professionalId: perfil.id },
        orderBy: { criadoEm: "desc" },
        select: {
          id: true,
          valor: true,
          status: true,
          liberadoEm: true,
          pagoEm: true,
          booking: { select: { id: true, data: true, tipoServico: true } },
        },
      })
    : [];

  const prazoDias = await getSettingNumber("PRAZO_LIBERACAO_REPASSE_DIAS", 2);

  const recebido = payouts.filter((p) => p.status === "PAGO").reduce((s, p) => s + p.valor, 0);
  const aReceber = payouts.filter((p) => p.status !== "PAGO" && p.status !== "CANCELADO").reduce((s, p) => s + p.valor, 0);

  return (
    <section className="space-y-6">
      <h1 className="titulo text-2xl text-marinho-900">Ganhos</h1>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-areia-200 p-5">
          <p className="titulo text-3xl text-marinho-900">{formatBRL(recebido)}</p>
          <p className="mt-1 text-sm text-areia-600">já recebido</p>
        </div>
        <div className="rounded-xl border border-areia-200 p-5">
          <p className="titulo text-3xl text-marinho-900">{formatBRL(aReceber)}</p>
          <p className="mt-1 text-sm text-areia-600">a receber</p>
        </div>
      </div>

      {payouts.length === 0 ? (
        <EmptyState titulo="Sem repasses ainda" descricao="Cada serviço concluído gera um repasse, liberado alguns dias depois." />
      ) : (
        <ul className="divide-y divide-areia-100 rounded-xl border border-areia-200 text-sm">
          {payouts.map((p) => (
            <li key={p.id} className="flex items-center justify-between px-4 py-3">
              <span className="text-areia-800">
                {formatData(p.booking.data)} · {p.booking.tipoServico}
              </span>
              <span className="flex items-center gap-3">
                <span className="text-areia-600">{formatBRL(p.valor)}</span>
                <span className="text-areia-400">{STATUS_PAYOUT[p.status]}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <ComoRecebo prazoDias={prazoDias} chavePix={perfil?.repassePixChave ?? undefined} />
    </section>
  );
}
