"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { EM_ABERTO, impedimentoParaExcluir, temConflito } from "@/lib/admin/gestao";
import type { AdminBookingState } from "@/lib/admin/bookings-actions";
import { cancelarComPolitica } from "@/lib/bookings/cancelamento";
import { removerCobrancaAberta } from "@/lib/bookings/cobranca";
import { prazoDeRecusa } from "@/lib/bookings/designacao";
import { avisarAdminsDoBooking, avisarAlteracao, avisarCancelamento, avisarDesignacao, avisarServicoRetirado } from "@/lib/email/notificacoes";
import { dataDeInput, horaParaMinutos, instanteDoServico } from "@/lib/format";
import { atribuirProximaDaFila } from "@/lib/matching";
import { DURACOES } from "@/lib/pricing/tabela";
import { avisarNovaProfissional, situacaoDoValor } from "@/lib/whatsapp/avisos";

const SERIE_EM_OFERTA =
  "Uma profissional está respondendo à oferta da série inteira, que começa por este serviço. Espere a resposta e tente de novo.";
const MUDOU = "Este agendamento acabou de mudar. Atualize a página e confira antes de tentar de novo.";

function atualizarTelas() {
  revalidatePath("/admin", "layout");
  revalidatePath("/cliente", "layout");
  revalidatePath("/profissional", "layout");
}

const texto = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`);
const opcional = (max: number) => texto(max).transform((v) => v || null);

const edicaoSchema = z.object({
  bookingId: z.string().min(1),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").refine((v) => !Number.isNaN(Date.parse(v)), "Data inválida."),
  inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe o horário."),
  duracaoMinutos: z.coerce.number().refine((v) => (DURACOES as readonly number[]).includes(v), "Duração inválida."),
  // Ausente quando já existe cobrança: o campo vem desabilitado.
  valor: z
    .string()
    .trim()
    .regex(/^\d{1,5}([.,]\d{1,2})?$/, "Informe o valor em reais, como 240,00.")
    .transform((v) => Math.round(Number(v.replace(",", ".")) * 100))
    .refine((v) => v >= 500, "O valor mínimo é R$ 5,00.")
    .optional(),
  cep: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length === 8, "O CEP precisa ter 8 dígitos."),
  logradouro: texto(200).min(1, "Informe a rua."),
  numero: texto(20).min(1, "Informe o número."),
  complemento: opcional(120),
  bairro: texto(120).min(1, "Informe o bairro."),
  referencia: opcional(200),
  observacoes: opcional(500),
});

export async function editarAgendamento(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const parsed = edicaoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;

  const b = await db.booking.findUnique({
    where: { id: d.bookingId },
    include: {
      address: true,
      payment: { select: { status: true } },
      offers: { where: { status: "PENDENTE" }, select: { abrangeSerie: true } },
    },
  });
  if (!b || !EM_ABERTO.includes(b.status)) return { erro: "Só dá para editar serviço que ainda não começou." };

  const quando = { data: dataDeInput(d.data), inicioMin: horaParaMinutos(d.inicio), duracaoMinutos: d.duracaoMinutos };
  const mudouHorario =
    b.data.toISOString().slice(0, 10) !== d.data || b.inicioMin !== quando.inicioMin || b.duracaoMinutos !== quando.duracaoMinutos;
  const endereco = {
    cep: d.cep,
    logradouro: d.logradouro,
    numero: d.numero,
    complemento: d.complemento,
    bairro: d.bairro,
    referencia: d.referencia,
  };
  const mudouEndereco = (Object.keys(endereco) as (keyof typeof endereco)[]).some((k) => (b.address[k] || null) !== (endereco[k] || null));
  const novoValor = d.valor !== undefined && d.valor !== b.valorTotal ? d.valor : null;
  const mudouObservacao = (b.observacoesCliente || null) !== d.observacoes;
  if (!mudouHorario && !mudouEndereco && novoValor === null && !mudouObservacao) return { erro: "Nada foi alterado." };

  if (novoValor !== null && b.payment) return { erro: "A cobrança já foi gerada, então o valor não muda mais." };
  if (novoValor !== null && novoValor <= b.valorExtras) return { erro: "O valor precisa ser maior que o dos adicionais." };
  if (mudouHorario) {
    if (quando.inicioMin + quando.duracaoMinutos > 24 * 60) return { erro: "O serviço precisa terminar no mesmo dia." };
    if (instanteDoServico(quando.data, quando.inicioMin) <= new Date()) return { erro: "Escolha uma data e um horário que ainda não passaram." };
    if (b.offers.some((o) => o.abrangeSerie)) return { erro: SERIE_EM_OFERTA };
    if (b.professionalId && (await temConflito(b.professionalId, b.id, quando))) {
      return { erro: "A profissional já tem outro serviço nesse horário. Troque a profissional antes ou escolha outro horário." };
    }
  }

  const salvou = await db.$transaction(async (tx) => {
    const { count } = await tx.booking.updateMany({
      // Alguém pode ter aceitado, pago ou cancelado enquanto o formulário estava aberto.
      where: { id: b.id, atualizadoEm: b.atualizadoEm },
      data: {
        observacoesCliente: d.observacoes,
        ...(mudouHorario ? quando : {}),
        // A parte da profissional mantém a proporção combinada no agendamento.
        ...(novoValor !== null ? valores(novoValor, b) : {}),
        // Ela aceitou outro horário: volta a ter prazo para confirmar ou recusar.
        ...(mudouHorario && b.professionalId
          ? { designadoEm: new Date(), recusaAte: prazoDeRecusa(quando.data, quando.inicioMin), recebimentoConfirmadoEm: null }
          : {}),
      },
    });
    if (count === 0) return false;
    if (mudouEndereco) {
      // O endereço salvo da cliente pode servir a outros serviços, que não mudaram.
      const compartilhado = await tx.booking.count({ where: { addressId: b.addressId, id: { not: b.id } } });
      const naSerie = await tx.bookingSeries.count({ where: { addressId: b.addressId } });
      if (compartilhado || naSerie) {
        const novo = await tx.address.create({
          data: { ...endereco, clientId: b.clientId, apelido: b.address.apelido, cidade: b.address.cidade, uf: b.address.uf },
        });
        await tx.booking.update({ where: { id: b.id }, data: { addressId: novo.id } });
      } else {
        await tx.address.update({ where: { id: b.addressId }, data: endereco });
      }
    }
    if (mudouHorario && !b.professionalId) {
      // Quem não respondeu ou perdeu o prazo no horário antigo pode ser chamada de novo.
      await tx.bookingOffer.deleteMany({ where: { bookingId: b.id, status: { in: ["PENDENTE", "EXPIRADA"] } } });
    }
    return true;
  });
  if (!salvou) return { erro: MUDOU };

  const pago = b.status === "AGENDADO";
  if (mudouHorario || mudouEndereco || novoValor !== null) {
    await avisarAlteracao(b.id, mudouEndereco && !mudouHorario);
  }
  if (b.professionalId && mudouHorario) await avisarDesignacao(b.id);
  if (b.professionalId && pago && (mudouHorario || mudouEndereco)) await avisarNovaProfissional(b.id);

  let fila = "";
  if (mudouHorario && b.status === "AGUARDANDO_PROFISSIONAL") {
    try {
      const r = await atribuirProximaDaFila(b.id);
      fila = r.status === "OFERTA_ENVIADA" ? " Uma profissional recebeu a oferta no novo horário." : " Nenhuma profissional está disponível no novo horário.";
    } catch (err) {
      console.error("[admin] fila após edição falhou", b.id, err);
      fila = " Não consegui chamar a próxima profissional. Use \"Reprocessar fila\".";
    }
  }
  atualizarTelas();
  return { ok: `Alterações salvas.${fila}${b.professionalId && mudouHorario ? " A profissional precisa confirmar o novo horário." : ""}` };
}

function valores(total: number, b: { valorTotal: number; valorExtras: number; repasseProfissional: number }) {
  const repasseProfissional = Math.round((total * b.repasseProfissional) / b.valorTotal);
  return { valorTotal: total, valorServico: total - b.valorExtras, repasseProfissional, taxaPlataforma: total - repasseProfissional };
}

const SELECT_PARA_ENCERRAR = {
  id: true,
  status: true,
  data: true,
  inicioMin: true,
  professionalId: true,
  payment: { select: { id: true, status: true, providerId: true, valor: true } },
  payout: { select: { id: true } },
  offers: { where: { status: "PENDENTE" as const, abrangeSerie: true }, select: { id: true } },
};

/** Tira do provedor a cobrança que ainda dava para pagar. Devolve o erro, se houver. */
async function encerrarCobranca(payment: { id: string; status: string; providerId: string | null } | null): Promise<string | null> {
  if (!payment || !["PENDENTE", "FALHOU"].includes(payment.status)) return null;
  const r = await removerCobrancaAberta(payment);
  if (r === "PAGA") {
    atualizarTelas();
    return "O pagamento da cliente acabou de ser confirmado. Atualize a página e confira antes de continuar.";
  }
  return r === "FALHOU" ? "Não consegui cancelar a cobrança no Asaas agora. Nada foi alterado; tente de novo em instantes." : null;
}

export async function cancelarPeloAdmin(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300);
  const devolver = formData.get("devolver") === "on";
  if (!motivo) return { erro: "Escreva o motivo do cancelamento." };

  const b = await db.booking.findUnique({ where: { id: bookingId }, select: SELECT_PARA_ENCERRAR });
  if (!b || !EM_ABERTO.includes(b.status)) return { erro: "Só dá para cancelar serviço que ainda não começou." };
  if (b.offers.length > 0) return { erro: SERIE_EM_OFERTA };

  const erro = await encerrarCobranca(b.payment);
  if (erro) return { erro };

  const pago = b.payment?.status === "PAGO_RETIDO";
  const { estorno } = await cancelarComPolitica(b, {
    // Quem decide a devolução aqui é o admin, não o prazo.
    prazoHoras: devolver ? -Infinity : Infinity,
    canceladoPor: "ADMIN",
    motivo,
  });

  const situacao = pago && !devolver ? "sem devolução" : situacaoDoValor(pago, estorno);
  await avisarAdminsDoBooking(bookingId, "CANCELADO", `Cancelado pela administração. Situação do valor: ${situacao}.`);
  if (b.professionalId) await avisarServicoRetirado(bookingId, b.professionalId, "a administração cancelou o serviço");
  await avisarCancelamento(bookingId, situacao);
  atualizarTelas();
  return { ok: `Serviço cancelado. Situação do valor: ${situacao}.` };
}

/** Apaga de vez. Só o que nunca teve dinheiro: serviço pago se cancela, e o registro fica. */
export async function excluirAgendamento(_prev: AdminBookingState, formData: FormData): Promise<AdminBookingState> {
  const admin = await requireRole("ADMIN");
  const bookingId = String(formData.get("bookingId") ?? "");
  const b = await db.booking.findUnique({ where: { id: bookingId }, select: SELECT_PARA_ENCERRAR });
  if (!b) return { erro: "Este agendamento já foi excluído. Atualize a página." };
  const impedimento = impedimentoParaExcluir(b);
  if (impedimento) return { erro: impedimento };
  if (b.offers.length > 0) return { erro: SERIE_EM_OFERTA };

  const erro = await encerrarCobranca(b.payment);
  if (erro) return { erro };

  // O aviso lê o serviço, então sai antes de ele sumir.
  if (b.professionalId && b.status !== "CANCELADO") {
    await avisarServicoRetirado(bookingId, b.professionalId, "a administração cancelou o serviço");
  }
  const { count } = await db.booking.deleteMany({
    where: { id: bookingId, status: b.status, payment: { is: null }, payout: { is: null } },
  });
  if (count === 0) return { erro: MUDOU };
  console.info("[admin] agendamento excluído", bookingId, "por", admin.id);
  atualizarTelas();
  return { ok: "Agendamento excluído." };
}
