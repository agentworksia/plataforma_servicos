import { ATENDIMENTO } from "@/lib/marca";
import { z } from "zod";
import { DURACOES, duracoesDisponiveis, ehSobAnalise } from "@/lib/pricing/tabela";
import { horarioPermitido, MENSAGEM_HORARIO } from "@/lib/horarios";
import { horaParaMinutos } from "@/lib/format";

const digitos = (v: string) => v.replace(/\D/g, "");

export const DURACOES_VALIDAS = DURACOES;

export const RECORRENCIAS = [
  { value: "AVULSA", label: "Avulsa (uma vez)" },
  { value: "SEMANAL", label: "Semanal" },
  { value: "QUINZENAL", label: "Quinzenal" },
  { value: "MENSAL", label: "Mensal" },
] as const;

export const agendamentoSchema = z
  .object({
    tipoServico: z.enum(["DIARIA_PADRAO", "PASSADORIA", "POS_OBRA", "CORPORATIVA", "DOG_WALKER"]),

    enderecoId: z.string().trim().optional(),
    cep: z.string().trim().transform(digitos).optional(),
    logradouro: z.string().trim().max(200).optional(),
    numero: z.string().trim().max(20).optional(),
    complemento: z.string().trim().max(120).optional(),
    bairro: z.string().trim().max(120).optional(),
    cidade: z.string().trim().max(120).optional(),
    referencia: z.string().trim().max(200).optional(),

    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
    inicio: z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido"),
    duracaoMinutos: z.coerce.number().refine((v) => (DURACOES_VALIDAS as readonly number[]).includes(v), "Duração inválida"),
    recorrencia: z.enum(["AVULSA", "SEMANAL", "QUINZENAL", "MENSAL"]),
    metodoPagamento: z.enum(["PIX", "CARTAO"]),
    observacoes: z.string().trim().max(500).optional(),

    // CPF ou CNPJ de quem paga. Só é pedido a quem ainda não tem no perfil; a validação
    // de verdade (dígitos, e PF vs PJ) fica no server action, que sabe o tipo da conta.
    documento: z
      .string()
      .trim()
      .transform(digitos)
      .optional()
      .transform((v) => (v ? v : undefined)),

    // "" = sem preferência; a plataforma escolhe pela fila.
    preferidaId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined)),
  })
  .refine((d) => !ehSobAnalise(d.tipoServico), {
    error: `Esse serviço é só sob análise. Fale com a gente por ${ATENDIMENTO.canal} para receber o valor.`,
    path: ["tipoServico"],
  })
  .refine(
    (d) =>
      (d.enderecoId && d.enderecoId !== "novo") ||
      (d.cep?.length === 8 && d.logradouro && d.numero && d.bairro && d.cidade),
    { error: "Preencha o endereço completo (CEP, rua, número, bairro e cidade).", path: ["cidade"] },
  )
  .refine((d) => new Date(`${d.data}T12:00:00Z`).getTime() > Date.now() + 12 * 3600_000, {
    error: "Escolha uma data a partir de amanhã.",
    path: ["data"],
  })
  .refine(
    (d) =>
      ehSobAnalise(d.tipoServico) ||
      (duracoesDisponiveis(d.tipoServico) as readonly number[]).includes(d.duracaoMinutos),
    {
      error: "Essa duração não é vendida para o serviço escolhido.",
      path: ["duracaoMinutos"],
    },
  )
  .superRefine((d, ctx) => {
    if (horarioPermitido(d.duracaoMinutos, horaParaMinutos(d.inicio))) return;
    ctx.addIssue({
      code: "custom",
      path: ["inicio"],
      message: d.duracaoMinutos === 240 ? MENSAGEM_HORARIO["4h"] : MENSAGEM_HORARIO.comercial,
    });
  })
;

export type AgendamentoInput = z.infer<typeof agendamentoSchema>;
