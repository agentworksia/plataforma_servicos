import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatInstante, formatTelefone } from "@/lib/format";
import { envioLigado } from "@/lib/whatsapp";
import { janelaAberta } from "@/lib/whatsapp/atendimento";
import { linkDaConversa } from "@/lib/whatsapp/manual";
import { MARCA } from "@/lib/marca";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusMensagem } from "@/generated/prisma/enums";
import { CaixaDeResposta, RolaAteOFim, Sincroniza } from "./conversa";

export const metadata: Metadata = { title: "Atendimento" };

const ENTREGA: Record<StatusMensagem, string> = {
  ENVIADA: "enviada",
  ENTREGUE: "entregue",
  LIDA: "lida",
  FALHOU: "não foi entregue",
};

/** Número de fora do Brasil sai como "+1646…": com 11 dígitos, pareceria um celular com DDD. */
const numeroDe = (x: { telefone: string; waId: string }) => (x.waId.startsWith("55") ? formatTelefone(x.telefone) : `+${x.waId}`);

export default async function AdminAtendimentoPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireRole("ADMIN");
  const { c } = await searchParams;

  const [conversas, aberta, ligado] = await Promise.all([
    db.conversaWhatsapp.findMany({
      orderBy: { ultimaMensagemEm: "desc" },
      take: 100,
      include: { mensagens: { orderBy: { criadoEm: "desc" }, take: 1, select: { texto: true, autor: true } } },
    }),
    c
      ? db.conversaWhatsapp.findUnique({
          where: { id: c },
          include: { mensagens: { orderBy: { criadoEm: "desc" }, take: 200 } },
        })
      : null,
    envioLigado(),
  ]);

  const telefones = [...new Set([...conversas.map((x) => x.telefone), ...(aberta ? [aberta.telefone] : [])])];
  const cadastros = await db.user.findMany({
    where: { telefone: { in: telefones } },
    select: { name: true, telefone: true, role: true, professionalProfile: { select: { id: true } } },
  });
  const cadastrosDe = (telefone: string) => cadastros.filter((u) => u.telefone === telefone);
  const nomeDe = (x: { telefone: string; waId: string; nomePerfil: string | null }) =>
    cadastrosDe(x.telefone)[0]?.name ?? x.nomePerfil ?? numeroDe(x);

  const mensagens = aberta ? [...aberta.mensagens].reverse() : [];

  return (
    <section>
      <Sincroniza conversaId={aberta?.id ?? null} naoLidas={aberta?.naoLidas ?? 0} />
      <div className={cn(aberta && "hidden md:block")}>
        <h1 className="titulo text-2xl text-marinho-900">Atendimento</h1>
        <p className="mt-1 text-areia-600">Mensagens que chegam no WhatsApp da plataforma.</p>
      </div>

      {conversas.length === 0 ? (
        <div className="mt-6">
          <EmptyState titulo="Nenhuma conversa ainda" descricao="Quando alguém escrever para o WhatsApp, a mensagem aparece aqui." />
        </div>
      ) : (
        <div className="grid overflow-hidden rounded-cartao border border-areia-200 bg-white md:mt-6 md:h-[70vh] md:grid-cols-[300px_1fr]">
          <ul className={cn("divide-y divide-areia-100 overflow-y-auto md:border-r md:border-areia-200", aberta && "hidden md:block")}>
            {conversas.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/admin/atendimento?c=${x.id}`}
                  prefetch={false}
                  aria-current={x.id === aberta?.id ? "true" : undefined}
                  className={cn("block px-4 py-3 hover:bg-areia-50", x.id === aberta?.id && "bg-marinho-50 hover:bg-marinho-50")}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-areia-900", x.naoLidas > 0 ? "font-bold" : "font-medium")}>{nomeDe(x)}</span>
                    {x.naoLidas > 0 && (
                      <span className="numeros shrink-0 rounded-full bg-laranja-600 px-2 py-0.5 text-xs font-bold text-white">
                        {x.naoLidas}
                        <span className="sr-only"> não lidas</span>
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-sm text-areia-600">
                    {x.mensagens[0]?.autor ? "Você: " : ""}
                    {x.mensagens[0]?.texto}
                  </span>
                  <span className="numeros text-xs text-areia-500">{formatInstante(x.ultimaMensagemEm)}</span>
                </Link>
              </li>
            ))}
          </ul>

          {aberta ? (
            <div className="flex h-[calc(100dvh-11rem)] min-h-0 min-w-0 flex-col md:h-auto">
              <header className="border-b border-areia-200 px-4 py-3">
                <Link href="/admin/atendimento" className="text-sm font-medium text-marinho-700 md:hidden">
                  ← Conversas
                </Link>
                <h2 className="titulo-secao text-areia-900">{nomeDe(aberta)}</h2>
                <p className="flex flex-wrap gap-x-3 text-sm text-areia-600">
                  <span className="numeros">{numeroDe(aberta)}</span>
                  {cadastrosDe(aberta.telefone).length === 0 && <span>Sem cadastro</span>}
                  {cadastrosDe(aberta.telefone).map((u, i) =>
                    u.professionalProfile ? (
                      <Link key={i} href={`/admin/profissionais/${u.professionalProfile.id}`} className="text-marinho-700 hover:underline">
                        Ver cadastro de profissional
                      </Link>
                    ) : (
                      <span key={i}>{u.role === "ADMIN" ? "Administração" : "Cliente"}</span>
                    ),
                  )}
                </p>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto bg-areia-50 p-4" tabIndex={0} role="log" aria-label="Mensagens">
                <ol className="space-y-2">
                  {mensagens.map((m) => (
                    <li key={m.id} className={cn("flex", m.autor && "justify-end")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-xl px-3 py-2 text-sm",
                          m.autor ? "bg-marinho-100 text-areia-900" : "border border-areia-200 bg-white text-areia-900",
                        )}
                      >
                        {m.autor && <p className="text-xs text-areia-600">{m.autor}</p>}
                        <p className="whitespace-pre-wrap wrap-anywhere">{m.texto}</p>
                        <p className={cn("numeros mt-1 text-xs", m.status === "FALHOU" ? "font-medium text-red-700" : "text-areia-600")}>
                          {formatInstante(m.criadoEm)}
                          {m.status && ` · ${ENTREGA[m.status]}`}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
                <RolaAteOFim ultima={mensagens.at(-1)?.id ?? ""} />
              </div>

              {!ligado ? (
                <div className="border-t border-areia-200 bg-laranja-50 px-4 py-3 text-sm text-areia-800">
                  <p>O envio pelo painel está desligado. Responda pelo WhatsApp do seu aparelho: a resposta sai do seu número e não aparece aqui.</p>
                  <a
                    href={linkDaConversa(aberta.waId, `Olá! Aqui é da ${MARCA.nome}, respondendo à sua mensagem.`)}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(buttonVariants({ size: "sm" }), "mt-2")}
                  >
                    Responder pelo WhatsApp
                  </a>
                </div>
              ) : janelaAberta(aberta.ultimaRecebidaEm) ? (
                <CaixaDeResposta key={aberta.id} conversaId={aberta.id} />
              ) : (
                <p className="border-t border-areia-200 bg-laranja-50 px-4 py-3 text-sm text-areia-800">
                  Passaram 24 horas da última mensagem desta pessoa. O WhatsApp só deixa responder por aqui quando ela escrever de novo.
                </p>
              )}
            </div>
          ) : (
            <p className="hidden place-items-center p-8 text-areia-600 md:grid">Escolha uma conversa para ler e responder.</p>
          )}
        </div>
      )}
    </section>
  );
}
