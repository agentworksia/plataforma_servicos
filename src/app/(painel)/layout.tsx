import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { logoutAction } from "@/lib/auth/actions";
import { Logo } from "@/components/marca";
import { PainelNav, type NavItem } from "@/components/painel-nav";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Role } from "@/generated/prisma/enums";

const NAV_POR_PAPEL: Record<Role, NavItem[]> = {
  CLIENTE: [
    { href: "/cliente", label: "Agendamentos" },
    { href: "/cliente/enderecos", label: "Endereços" },
    { href: "/cliente/pagamentos", label: "Pagamentos" },
  ],
  PROFISSIONAL: [
    { href: "/profissional", label: "Ofertas" },
    { href: "/profissional/agenda", label: "Agenda" },
    { href: "/profissional/ganhos", label: "Ganhos" },
    { href: "/profissional/assinatura", label: "Plano" },
    { href: "/profissional/avaliacoes", label: "Avaliações" },
  ],
  ADMIN: [
    { href: "/admin", label: "Visão geral" },
    { href: "/admin/dashboards", label: "Dashboards" },
    { href: "/admin/atendimento", label: "Atendimento" },
    { href: "/admin/clientes", label: "Clientes" },
    { href: "/admin/profissionais", label: "Profissionais" },
    { href: "/admin/ranking", label: "Ranking" },
    { href: "/admin/agendamentos", label: "Agendamentos" },
    { href: "/admin/aguardando", label: "Aguardando" },
    { href: "/admin/repasses", label: "Repasses" },
    { href: "/admin/precos", label: "Preços" },
    { href: "/admin/regioes", label: "Regiões" },
  ],
};

export default async function PainelLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const porLer = user.role === "ADMIN" ? await db.conversaWhatsapp.count({ where: { naoLidas: { gt: 0 } } }) : 0;
  const itens = NAV_POR_PAPEL[user.role].map((i) => (i.href === "/admin/atendimento" ? { ...i, contador: porLer } : i));

  return (
    // Fundo opaco de propósito: o painel mostra valores e datas, e a marca d'água do
    // layout raiz atravessaria os cartões, que estruturam só com borda.
    <div className="relative flex min-h-screen flex-col bg-areia-100">
      <header className="sticky top-0 z-30 border-b border-areia-200 bg-areia-50/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Logo />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-areia-500 sm:inline">{user.email}</span>
            <form action={logoutAction}>
              <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Sair
              </button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-2">
          <PainelNav items={itens} />
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</div>
    </div>
  );
}
