import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { avisosQueNaoChegaram } from "@/lib/avisos/registro";

export const metadata: Metadata = { title: "Visão geral" };

const CARTAO =
  "rounded-xl border border-areia-200 p-5 transition-colors hover:border-marinho-300 hover:bg-marinho-50/40";

export default async function AdminPage() {
  await requireRole("ADMIN");
  const [cadastros, semProfissional, semPagamento, devolucoes, repasses, recusados] = await Promise.all([
    db.professionalProfile.count({ where: { status: "PENDENTE" } }),
    db.booking.count({ where: { status: "AGUARDANDO_PROFISSIONAL" } }),
    db.booking.count({ where: { status: "AGUARDANDO_PAGAMENTO" } }),
    db.payment.count({ where: { status: "REEMBOLSO_RECUSADO" } }),
    db.payout.count({ where: { status: "PENDENTE" } }),
    avisosQueNaoChegaram(24),
  ]);

  const cartoes = [
    {
      href: "/admin/profissionais?status=PENDENTE",
      valor: cadastros,
      rotulo: cadastros === 1 ? "profissional aguardando aprovação" : "profissionais aguardando aprovação",
    },
    {
      href: "/admin/aguardando",
      valor: semProfissional,
      rotulo: semProfissional === 1 ? "serviço sem profissional" : "serviços sem profissional",
    },
    {
      href: "/admin/aguardando",
      valor: semPagamento,
      rotulo: semPagamento === 1 ? "serviço aguardando pagamento" : "serviços aguardando pagamento",
    },
    {
      href: "/admin/repasses",
      valor: repasses,
      rotulo: repasses === 1 ? "repasse a liberar" : "repasses a liberar",
    },
  ];

  return (
    <section>
      <h1 className="titulo text-2xl text-marinho-900">Visão geral</h1>
      <p className="mt-1 text-areia-600">O que precisa da sua atenção agora.</p>

      {devolucoes > 0 && (
        <Link
          href="/admin/aguardando"
          className="mt-6 block rounded-xl border border-laranja-200 bg-laranja-50 p-4 text-sm font-medium text-laranja-700"
        >
          {devolucoes === 1 ? "1 devolução foi recusada" : `${devolucoes} devoluções foram recusadas`} pelo Asaas. Ver
          motivo e tentar de novo.
        </Link>
      )}

      {recusados > 0 && (
        <Link
          href="/admin/avisos"
          className="mt-6 block rounded-xl border border-laranja-200 bg-laranja-50 p-4 text-sm font-medium text-laranja-700"
        >
          {recusados === 1 ? "1 aviso não chegou" : `${recusados} avisos não chegaram`} nas últimas
          24 horas. Ver quem ficou sem aviso e o motivo.
        </Link>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {cartoes.map((c) => (
          <Link key={c.rotulo} href={c.href} className={CARTAO}>
            <p className="titulo text-3xl text-marinho-900">{c.valor}</p>
            <p className="mt-1 text-sm text-areia-600">{c.rotulo}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
