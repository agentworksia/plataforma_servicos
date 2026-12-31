import { ActionForm } from "@/components/action-form";
import { atribuirManualmente } from "@/lib/admin/bookings-actions";
import type { OpcaoProfissional } from "@/lib/admin/designacao";

function plural(n: number): string {
  return n === 1 ? "1 diária" : `${n} diárias`;
}

function rotulo(p: OpcaoProfissional): string {
  if (!p.emDia) return `${p.nome} — sem plano em dia`;
  const partes = [plural(p.diarias)];
  if (!p.atende) partes.push("não atende este serviço/cidade");
  return `${p.sugerida ? "★ " : ""}${p.nome} — ${partes.join(" · ")}`;
}

/**
 * Seletor de designação manual. Serve tanto para atribuir a primeira profissional quanto
 * para trocar quem já estava designado e não respondeu — a server action é a mesma e é
 * idempotente na cobrança (não cobra de novo um serviço já pago).
 *
 * A lista vem ordenada por `preparaOpcoesDeDesignacao`: quem tem menos diárias pela frente
 * aparece primeiro, e a primeira que pode atender leva a estrela. Nada vem pré-selecionado:
 * a sugestão orienta, quem escolhe é o admin. Sem plano em dia a opção é desabilitada.
 */
export function DesignarProfissional({
  bookingId,
  atual,
  opcoes,
}: {
  bookingId: string;
  atual?: string | null;
  opcoes: OpcaoProfissional[];
}) {
  const sugerida = opcoes.find((p) => p.sugerida);
  return (
    <div className="min-w-0 max-w-full space-y-1">
      <ActionForm
        action={atribuirManualmente}
        submitLabel={atual ? "Trocar" : "Atribuir"}
        size="sm"
        className="flex flex-wrap items-end gap-2 space-y-0"
      >
        <input type="hidden" name="bookingId" value={bookingId} />
        <select
          name="professionalId"
          defaultValue=""
          className="h-9 w-full min-w-0 rounded-lg sm:w-auto border border-areia-300 bg-white px-2 text-sm"
        >
          <option value="" disabled>
            {atual ? `Trocar ${atual} por…` : "Escolher profissional…"}
          </option>
          {opcoes.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.emDia}>
              {rotulo(p)}
            </option>
          ))}
        </select>
      </ActionForm>
      <p className="text-xs text-areia-500">
        {sugerida
          ? `Sugestão: ${sugerida.nome}, com ${plural(sugerida.diarias)} agendada${sugerida.diarias === 1 ? "" : "s"} daqui para frente.`
          : "Nenhuma profissional com plano em dia atende este serviço nesta cidade."}
      </p>
    </div>
  );
}
