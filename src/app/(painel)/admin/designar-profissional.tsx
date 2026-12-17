import { ActionForm } from "@/components/action-form";
import { atribuirManualmente } from "@/lib/admin/bookings-actions";

export type OpcaoProfissional = { id: string; nome: string; emDia: boolean };

/**
 * Seletor de designação manual. Serve tanto para atribuir a primeira profissional quanto
 * para trocar quem já estava designado e não respondeu — a server action é a mesma e é
 * idempotente na cobrança (não cobra de novo um serviço já pago).
 *
 * `emDia=false` vira "sem acesso" na opção: a assinatura em dia é condição para a fila
 * automática, então o admin vê na hora de escolher quem pode ou não trabalhar.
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
  return (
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
        className="h-9 rounded-lg border border-areia-300 bg-white px-2 text-sm"
      >
        <option value="" disabled>
          {atual ? `Trocar ${atual} por…` : "Escolher profissional…"}
        </option>
        {opcoes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
            {p.emDia ? "" : " — sem acesso"}
          </option>
        ))}
      </select>
    </ActionForm>
  );
}
