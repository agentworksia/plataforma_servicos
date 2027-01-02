"use client";

import { buttonVariants } from "@/components/ui/button";
import { anotarAvisoManual } from "@/lib/admin/avisos-manuais-actions";

/** Abre a conversa no WhatsApp do aparelho, com o texto pronto, e anota no painel. */
export function LinkWhatsapp({ href, bookingId, tipo, children }: { href: string; bookingId: string; tipo: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={() => void anotarAvisoManual(bookingId, tipo).catch(() => undefined)}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {children}
    </a>
  );
}
