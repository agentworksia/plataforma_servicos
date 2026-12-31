import type { ReactNode } from "react";
import { EM_ABERTO, impedimentoParaExcluir, type AgendamentoDoPainel } from "@/lib/admin/gestao";
import { cancelarPeloAdmin, excluirAgendamento } from "@/lib/admin/gestao-actions";
import { formatCep, minutosParaHora } from "@/lib/format";
import { duracoesDisponiveis } from "@/lib/pricing/tabela";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { FormularioEdicao } from "./formulario-edicao";

function Opcao({ titulo, grupo, children }: { titulo: string; grupo: string; children: ReactNode }) {
  return (
    <details name={grupo} className="group open:order-last open:w-full">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-botao border border-areia-300 bg-white px-3 text-sm font-medium text-areia-900 hover:border-areia-400 hover:bg-areia-100 group-open:bg-areia-100 [&::-webkit-details-marker]:hidden">
        {titulo}
      </summary>
      <div className="mt-3 rounded-xl border border-areia-200 bg-white p-4">{children}</div>
    </details>
  );
}

/** Editar, cancelar e excluir. Cada opção só aparece quando o serviço permite. */
export function GerenciarAgendamento({ b }: { b: AgendamentoDoPainel }) {
  const aberto = EM_ABERTO.includes(b.status);
  const excluivel = impedimentoParaExcluir(b) === null;
  if (!aberto && !excluivel) return null;
  const pago = b.payment?.status === "PAGO_RETIDO";
  const grupo = `gerenciar-${b.id}`;

  return (
    <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-areia-100 pt-3">
      {aberto && (
        <Opcao titulo="Editar" grupo={grupo}>
          <FormularioEdicao
            valores={{
              bookingId: b.id,
              data: b.data.toISOString().slice(0, 10),
              inicio: minutosParaHora(b.inicioMin),
              duracaoMinutos: b.duracaoMinutos,
              valor: (b.valorTotal / 100).toFixed(2).replace(".", ","),
              cep: formatCep(b.address.cep),
              logradouro: b.address.logradouro,
              numero: b.address.numero,
              complemento: b.address.complemento ?? "",
              bairro: b.address.bairro,
              referencia: b.address.referencia ?? "",
              observacoes: b.observacoesCliente ?? "",
            }}
            duracoes={[...new Set([...duracoesDisponiveis(b.tipoServico), b.duracaoMinutos])].sort((x, y) => x - y)}
            cidade={b.address.cidade}
            valorTravado={!!b.payment}
          />
        </Opcao>
      )}
      {aberto && (
        <Opcao titulo="Cancelar serviço" grupo={grupo}>
          <ActionForm action={cancelarPeloAdmin} submitLabel="Cancelar este serviço" pendingLabel="Cancelando…" variant="danger" size="sm" className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <p className="text-sm text-areia-700">
              A cliente e a profissional designada são avisadas. O serviço continua na lista de cancelados.
            </p>
            <label className="block text-sm font-medium text-areia-800">
              Motivo (só a equipe vê)
              <Input name="motivo" maxLength={300} required className="mt-1" placeholder="Ex.: a cliente não pagou" />
            </label>
            {pago && (
              <label className="flex items-center gap-2 text-sm text-areia-900">
                <input type="checkbox" name="devolver" defaultChecked className="size-4 accent-marinho-700" />
                Devolver o valor pago à cliente
              </label>
            )}
          </ActionForm>
        </Opcao>
      )}
      {excluivel && (
        <Opcao titulo="Excluir" grupo={grupo}>
          <ActionForm
            action={excluirAgendamento}
            submitLabel="Excluir de vez"
            pendingLabel="Excluindo…"
            variant="danger"
            size="sm"
            confirm="Excluir este agendamento? Isso não pode ser desfeito."
            className="space-y-3"
          >
            <input type="hidden" name="bookingId" value={b.id} />
            <p className="text-sm text-areia-700">
              O agendamento some de todas as telas, inclusive a da cliente, e ela não é avisada. Se ela precisa saber, use
              “Cancelar serviço”.
            </p>
          </ActionForm>
        </Opcao>
      )}
    </div>
  );
}
