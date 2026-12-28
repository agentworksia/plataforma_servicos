"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; contador?: number };

export function PainelNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  // Só o item mais específico fica aceso: "/admin" não acende em "/admin/ranking".
  const atual = items
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav className="flex gap-1 overflow-x-auto">
      {items.map((item) => {
        const ativo = item.href === atual;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "whitespace-nowrap rounded-botao px-3 py-1.5 text-sm font-medium transition-colors",
              ativo ? "bg-marinho-800 text-white" : "text-areia-600 hover:bg-areia-100 hover:text-marinho-800",
            )}
          >
            {item.label}
            {!!item.contador && (
              <span className="numeros ml-1.5 rounded-full bg-laranja-600 px-1.5 py-0.5 text-xs font-bold text-white">
                {item.contador}
                <span className="sr-only"> não lidas</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
