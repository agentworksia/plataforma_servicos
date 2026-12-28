import "server-only";
import { db } from "@/lib/db";
import { cobrancaJaValendo, estaEmDia, situacaoDaAssinatura } from "@/lib/assinaturas";
import { hojeEmBrasilia } from "@/lib/format";
import type { ProfessionalStatus } from "@/generated/prisma/enums";
import type { Janela, OndeServico } from "./filtros";
import { TIPOS, type Ordem, type Tipo } from "./painel-opcoes";

export type Diarista = {
  id: string;
  nome: string;
  nomeCurto: string;
  iniciais: string;
  status: ProfessionalStatus;
  /**
   * Diárias concluídas. Passeio de dog walker fica só em `porTipo`, porque dura no máximo uma
   * hora — a não ser com o filtro nele, quando são os passeios que se contam.
   */
  feitas: number;
  porTipo: Record<Tipo, number>;
  proximas: number;
  /** A data já passou e ela ainda não marcou como concluída, então não entra em `feitas`. */
  semConfirmacao: number;
  ultima: Date | null;
  /** O que as clientes pagaram pelos serviços concluídos, passeios inclusive. */
  valorServicos: number;
  comissao: number;
  mensalidades: number;
  /** Comissão + mensalidades. */
  paraPlataforma: number;
  emDia: boolean;
  assinatura: ReturnType<typeof situacaoDaAssinatura>;
  ativaAte: Date | null;
  /** Dias inteiros de acesso que restam; 0 quando venceu ou nunca teve. */
  diasRestantes: number;
  cadastro: Date;
};

const capitaliza = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1).toLocaleLowerCase("pt-BR");

/** O nome vem como foi digitado, às vezes todo em maiúsculas. */
function partesDoNome(nome: string): string[] {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return (p.length > 1 ? [p[0], p[p.length - 1]] : p).map(capitaliza);
}

/**
 * O que cada profissional fez e trouxe. Mensalidade não pertence a serviço nem a cidade: com um
 * desses filtros ligado ela fica de fora, senão o total misturaria as duas coisas.
 */
export async function montarDiaristas(janela: Janela, servico: OndeServico, ordem: Ordem): Promise<Diarista[]> {
  const pagas = { status: { in: ["PAGO_RETIDO", "LIBERADO"] as ("PAGO_RETIDO" | "LIBERADO")[] } };
  const filtrado = Object.keys(servico).length > 0;
  const [exigir, profissionais] = await Promise.all([
    cobrancaJaValendo(),
    db.professionalProfile.findMany({
      where: {
        OR: [
          { status: "APROVADA" },
          { bookings: { some: { status: "CONCLUIDO" } } },
          { assinatura: { is: { cobrancas: { some: pagas } } } },
        ],
      },
      select: {
        id: true,
        status: true,
        user: { select: { name: true, criadoEm: true } },
        assinatura: {
          select: {
            status: true,
            ativaAte: true,
            cobrancas: { where: { ...pagas, ...(janela ? { pagoEm: janela } : {}) }, select: { valor: true } },
          },
        },
        bookings: {
          where: {
            ...servico,
            // O período vale para o que já foi feito; o que vem pela frente aparece sempre.
            OR: [
              { status: "CONCLUIDO", ...(janela ? { data: janela } : {}) },
              { status: { in: ["AGENDADO", "EM_ANDAMENTO", "AGUARDANDO_PAGAMENTO"] } },
            ],
          },
          select: {
            status: true,
            data: true,
            tipoServico: true,
            duracaoMinutos: true,
            valorTotal: true,
            taxaPlataforma: true,
          },
        },
      },
    }),
  ]);

  // Compara o dia em texto: `data` volta do banco à meia-noite UTC e "hoje" é meio-dia UTC.
  const dia = (d: Date) => d.toISOString().slice(0, 10);
  const hoje = dia(hojeEmBrasilia());
  const agora = Date.now();

  return profissionais
    .map((p) => {
      const concluidos = p.bookings.filter((b) => b.status === "CONCLUIDO");
      const porTipo = Object.fromEntries(
        TIPOS.map((t) => [
          t.value,
          concluidos.filter((b) => b.tipoServico === t.tipo && (t.minutos === null || b.duracaoMinutos === t.minutos)).length,
        ]),
      ) as Record<Tipo, number>;

      const soPasseios = servico.tipoServico === "DOG_WALKER";
      const diarias = p.bookings.filter((b) => soPasseios || b.tipoServico !== "DOG_WALKER");
      const feitas = diarias.filter((b) => b.status === "CONCLUIDO");
      const abertas = diarias.filter((b) => b.status !== "CONCLUIDO");
      const comissao = concluidos.reduce((s, b) => s + b.taxaPlataforma, 0);
      const mensalidades = filtrado ? 0 : (p.assinatura?.cobrancas.reduce((s, c) => s + c.valor, 0) ?? 0);
      const ativaAte = p.assinatura?.ativaAte ?? null;
      const nome = p.user.name?.trim() || "—";
      const partes = partesDoNome(nome);

      return {
        id: p.id,
        nome,
        nomeCurto: partes.join(" "),
        iniciais: partes.map((x) => x[0]).join(""),
        status: p.status,
        feitas: feitas.length,
        porTipo,
        proximas: abertas.filter((b) => dia(b.data) >= hoje).length,
        semConfirmacao: abertas.filter((b) => b.status !== "AGUARDANDO_PAGAMENTO" && dia(b.data) < hoje).length,
        ultima: feitas.reduce<Date | null>((m, b) => (!m || b.data > m ? b.data : m), null),
        valorServicos: concluidos.reduce((s, b) => s + b.valorTotal, 0),
        comissao,
        mensalidades,
        paraPlataforma: comissao + mensalidades,
        emDia: !exigir || estaEmDia(p.assinatura),
        assinatura: situacaoDaAssinatura(p.assinatura, exigir),
        ativaAte,
        diasRestantes: ativaAte ? Math.max(0, Math.floor((ativaAte.getTime() - agora) / 86_400_000)) : 0,
        cadastro: p.user.criadoEm,
      };
    })
    .sort((a, b) => {
      const porDiarias = b.feitas - a.feitas;
      const porValor = b.paraPlataforma - a.paraPlataforma;
      return (ordem === "valor" ? porValor || porDiarias : porDiarias || porValor) || a.nome.localeCompare(b.nome, "pt-BR");
    });
}
