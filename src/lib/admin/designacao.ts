import "server-only";
import { db } from "@/lib/db";
import { chaveCidade } from "@/lib/regioes";
import { cobrancaJaValendo, estaEmDia } from "@/lib/assinaturas";
import { hojeEmBrasilia } from "@/lib/format";
import type { ServiceType } from "@/generated/prisma/enums";

export type OpcaoProfissional = {
  id: string;
  nome: string;
  /** Plano em dia (ou cobrança ainda não vigente). Sem isso não dá para designar. */
  emDia: boolean;
  /** Atende o tipo de serviço e a cidade do endereço. */
  atende: boolean;
  /** Diárias dela de hoje em diante: agendadas, em andamento ou aguardando pagamento. */
  diarias: number;
  sugerida: boolean;
};

type BookingParaDesignar = { tipoServico: ServiceType; address: { cidade: string } };

/**
 * Monta, uma vez por tela, a função que dá a lista de designação de cada serviço.
 *
 * A sugestão é quem tem menos diárias pela frente, para o trabalho chegar a quem ainda não
 * tem — mas só entre quem pode de fato atender: plano em dia, o tipo de serviço e a cidade.
 * É sugestão, não regra: o admin escolhe qualquer uma com plano em dia. Sem plano em dia a
 * opção vem desabilitada, e `atribuirManualmente` confere de novo no servidor.
 */
export async function preparaOpcoesDeDesignacao(): Promise<(b: BookingParaDesignar) => OpcaoProfissional[]> {
  const hoje = hojeEmBrasilia();
  const [aprovadas, areas, agenda, exigirAssinatura] = await Promise.all([
    db.professionalProfile.findMany({
      where: { status: "APROVADA" },
      select: {
        id: true,
        tiposServico: true,
        user: { select: { name: true } },
        assinatura: { select: { ativaAte: true } },
        areas: { select: { serviceAreaId: true } },
      },
    }),
    db.serviceArea.findMany({ where: { ativo: true }, select: { id: true, cidade: true } }),
    db.booking.groupBy({
      by: ["professionalId"],
      where: {
        professionalId: { not: null },
        status: { in: ["AGENDADO", "EM_ANDAMENTO", "AGUARDANDO_PAGAMENTO"] },
        data: { gte: hoje },
      },
      _count: true,
    }),
    cobrancaJaValendo(),
  ]);

  const diariasPor = new Map(agenda.map((g) => [g.professionalId, g._count]));
  const cidadePorArea = new Map(areas.map((a) => [a.id, chaveCidade(a.cidade)]));

  const base = aprovadas.map((p) => ({
    id: p.id,
    nome: p.user.name ?? "—",
    emDia: !exigirAssinatura || estaEmDia(p.assinatura),
    diarias: diariasPor.get(p.id) ?? 0,
    tipos: p.tiposServico,
    cidades: new Set(p.areas.map((a) => cidadePorArea.get(a.serviceAreaId)).filter(Boolean)),
  }));

  return (b) => {
    const cidade = chaveCidade(b.address.cidade);
    const opcoes = base.map((p) => ({
      id: p.id,
      nome: p.nome,
      emDia: p.emDia,
      diarias: p.diarias,
      atende: p.tipos.includes(b.tipoServico) && p.cidades.has(cidade),
      sugerida: false,
    }));
    // Primeiro quem pode atender; depois quem tem plano mas não cobre o tipo ou a cidade;
    // por último quem está sem plano, que aparece desabilitada.
    const grupo = (o: OpcaoProfissional) => (o.emDia && o.atende ? 0 : o.emDia ? 1 : 2);
    opcoes.sort((x, y) => grupo(x) - grupo(y) || x.diarias - y.diarias || x.nome.localeCompare(y.nome, "pt-BR"));
    if (opcoes[0] && grupo(opcoes[0]) === 0) opcoes[0].sugerida = true;
    return opcoes;
  };
}
