import Link from "next/link";
import { ATENDIMENTO, linkAtendimento, MARCA } from "@/lib/marca";
import { Simbolo } from "@/components/marca";

const LINKS = [
  { href: "/como-funciona", label: "Como funciona" },
  { href: "/agendar", label: "Agendar um serviço" },
  { href: "/seja-profissional", label: "Trabalhar como diarista" },
  { href: "/contato", label: "Contato" },
  { href: "/termos", label: "Termos de uso" },
  { href: "/privacidade", label: "Privacidade" },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-areia-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 sm:flex-row sm:justify-between">
        <div className="max-w-xs">
          <div className="flex items-center gap-2 text-marinho-800">
            <Simbolo lado={64} className="h-8 w-8" />
            <span className="titulo text-base">{MARCA.nome}</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-areia-600">
            Limpeza, passadoria, pós-obra, passeio com o cão e serviço corporativo em {MARCA.regiao}.
            Você só paga depois que uma profissional aceita o serviço.
          </p>

          {/* Sem canal visível, quem está avaliando se a plataforma é confiável não
              tinha a quem perguntar — e a política de privacidade prometia "canais de
              contato" que não existiam em tela nenhuma. */}
          <div className="mt-4 space-y-1 text-sm">
            {ATENDIMENTO.whatsapp && (
              <a
                href={linkAtendimento("Olá! Vim pelo site da Prime Diárias.")}
                target="_blank"
                rel="noreferrer"
                className="block text-marinho-700 hover:underline"
              >
                WhatsApp {ATENDIMENTO.whatsapp.exibicao}
              </a>
            )}
            <a href={`mailto:${MARCA.contato.email}`} className="block text-marinho-700 hover:underline">
              {MARCA.contato.email}
            </a>
          </div>
        </div>

        <nav className="grid gap-2 text-sm sm:text-right">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-areia-600 hover:text-marinho-700">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="border-t border-areia-200">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-areia-500">
          © {new Date().getFullYear()} {MARCA.nome} — {MARCA.regiao}
        </p>
      </div>
    </footer>
  );
}
