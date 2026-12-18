import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { formatCpfCnpj, formatInstante, formatTelefone } from "@/lib/format";
import { LABEL_COMO_CONHECEU } from "@/lib/validation/cadastro-comum";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Clientes" };

const LIMITE = 200;

/** Celular brasileiro → link de conversa no WhatsApp. */
function linkWhatsAppDe(telefone: string): string {
  const d = telefone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("55") && d.length > 11 ? d : `55${d}`}`;
}

export default async function AdminClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireRole("ADMIN");
  const { q } = await searchParams;
  const busca = q?.trim() ?? "";
  const buscaDigitos = busca.replace(/\D/g, "");

  const where = busca
    ? {
        OR: [
          { user: { name: { contains: busca, mode: "insensitive" as const } } },
          { user: { email: { contains: busca, mode: "insensitive" as const } } },
          ...(buscaDigitos.length >= 4
            ? [
                { user: { telefone: { contains: buscaDigitos } } },
                { cpf: { contains: buscaDigitos } },
                { cnpj: { contains: buscaDigitos } },
              ]
            : []),
        ],
      }
    : undefined;

  const [clientes, total] = await Promise.all([
    db.clientProfile.findMany({
      where,
      orderBy: { criadoEm: "desc" },
      take: LIMITE,
      select: {
        id: true,
        tipo: true,
        cpf: true,
        cnpj: true,
        razaoSocial: true,
        comprovanteResidenciaPath: true,
        comprovanteResidenciaEm: true,
        criadoEm: true,
        user: { select: { name: true, email: true, telefone: true, comoConheceu: true } },
        addresses: { select: { cidade: true }, orderBy: { criadoEm: "asc" } },
        _count: { select: { bookings: true } },
      },
    }),
    db.clientProfile.count({ where }),
  ]);

  return (
    <section>
      <h1 className="titulo text-2xl text-marinho-900">Clientes</h1>
      <p className="mt-1 text-areia-600">
        Dados de cadastro e contato. Celular e e-mail são obrigatórios no cadastro; contas antigas
        sem celular aparecem marcadas.
      </p>

      <form className="mt-4 flex max-w-md gap-2" role="search">
        <Input name="q" defaultValue={busca} placeholder="Nome, e-mail, celular ou CPF/CNPJ" aria-label="Buscar cliente" />
        <button type="submit" className={cn(buttonVariants({ variant: "outline" }))}>
          Buscar
        </button>
      </form>
      <p className="mt-2 text-sm text-areia-500">
        {total === 0
          ? "Nenhum cliente encontrado."
          : total > LIMITE
            ? `Mostrando os ${LIMITE} cadastros mais recentes de ${total}. Use a busca para achar os demais.`
            : `${total} ${total === 1 ? "cliente" : "clientes"}.`}
      </p>

      <div className="mt-4 space-y-3">
        {clientes.length === 0 && (
          <EmptyState titulo="Nada aqui" descricao={busca ? "Tente outra busca." : "Ainda não há clientes cadastrados."} />
        )}

        {clientes.map((c) => {
          const documento = c.tipo === "PJ" ? c.cnpj : c.cpf;
          const cidades = [...new Set(c.addresses.map((a) => a.cidade))];
          return (
            <div key={c.id} className="rounded-xl border border-areia-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-medium text-areia-900">
                    {c.user.name ?? "Sem nome"}
                    {c.tipo === "PJ" && c.razaoSocial ? (
                      <span className="font-normal text-areia-500"> · {c.razaoSocial}</span>
                    ) : null}
                  </div>
                  <div className="text-sm text-areia-500">Cadastro em {formatInstante(c.criadoEm)}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{c.tipo === "PJ" ? "Empresa" : "Pessoa física"}</Badge>
                  {c._count.bookings > 0 ? (
                    <Badge cor="verde">
                      {c._count.bookings} {c._count.bookings === 1 ? "agendamento" : "agendamentos"}
                    </Badge>
                  ) : (
                    <Badge cor="amarelo">Nunca agendou</Badge>
                  )}
                </div>
              </div>

              <dl className="mt-3 grid gap-x-6 gap-y-2 border-t border-areia-100 pt-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">Celular</dt>
                  <dd className="mt-0.5">
                    {c.user.telefone ? (
                      <a
                        href={linkWhatsAppDe(c.user.telefone)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-marinho-700 hover:underline"
                      >
                        {formatTelefone(c.user.telefone)} (WhatsApp)
                      </a>
                    ) : (
                      <span className="text-laranja-700">Não informado</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">E-mail</dt>
                  <dd className="mt-0.5 break-all">
                    <a href={`mailto:${c.user.email}`} className="text-marinho-700 hover:underline">
                      {c.user.email}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">
                    {c.tipo === "PJ" ? "CNPJ" : "CPF"}
                  </dt>
                  <dd className="mt-0.5 text-areia-900">{documento ? formatCpfCnpj(documento) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">Cidades dos endereços</dt>
                  <dd className="mt-0.5 text-areia-900">{cidades.length ? cidades.join(", ") : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">Como nos conheceu</dt>
                  <dd className="mt-0.5 text-areia-900">
                    {c.user.comoConheceu ? LABEL_COMO_CONHECEU[c.user.comoConheceu] : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-areia-500">Comprovante de residência</dt>
                  <dd className="mt-0.5">
                    {c.comprovanteResidenciaPath ? (
                      <a
                        href={`/admin/clientes/${c.id}/comprovante`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-marinho-700 hover:underline"
                      >
                        Abrir
                        {c.comprovanteResidenciaEm ? ` (enviado em ${formatInstante(c.comprovanteResidenciaEm)})` : ""}
                      </a>
                    ) : (
                      <span className="text-areia-500">Não enviado (cadastro anterior à exigência)</span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
    </section>
  );
}
