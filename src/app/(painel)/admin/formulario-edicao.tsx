"use client";

import { startTransition, useActionState, useId, type ReactNode } from "react";
import { editarAgendamento } from "@/lib/admin/gestao-actions";
import { formatDuracao } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ValoresDaEdicao = {
  bookingId: string;
  data: string;
  inicio: string;
  duracaoMinutos: number;
  valor: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  referencia: string;
  observacoes: string;
};

function Campo({ rotulo, className, children }: { rotulo: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="mt-1">{children(id)}</div>
    </div>
  );
}

export function FormularioEdicao({
  valores: v,
  duracoes,
  cidade,
  valorTravado,
}: {
  valores: ValoresDaEdicao;
  duracoes: number[];
  cidade: string;
  valorTravado: boolean;
}) {
  const [state, salvar, pending] = useActionState(editarAgendamento, undefined);

  return (
    <form
      // Pelo `action` o React limparia os campos depois de um erro, e o admin digitaria tudo de novo.
      onSubmit={(ev) => {
        ev.preventDefault();
        const dados = new FormData(ev.currentTarget);
        startTransition(() => salvar(dados));
      }}
      className="space-y-4"
    >
      <div key={JSON.stringify(v)} className="grid gap-3 sm:grid-cols-6">
        <input type="hidden" name="bookingId" value={v.bookingId} />
        <Campo rotulo="Data" className="sm:col-span-2">
          {(id) => <Input id={id} type="date" name="data" defaultValue={v.data} required />}
        </Campo>
        <Campo rotulo="Início" className="sm:col-span-1">
          {(id) => <Input id={id} type="time" name="inicio" defaultValue={v.inicio} required />}
        </Campo>
        <Campo rotulo="Duração" className="sm:col-span-1">
          {(id) => (
            <select
              id={id}
              name="duracaoMinutos"
              defaultValue={v.duracaoMinutos}
              className="h-10 w-full rounded-botao border border-areia-300 bg-white px-2 text-sm"
            >
              {duracoes.map((d) => (
                <option key={d} value={d}>
                  {formatDuracao(d)}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo rotulo="Valor (R$)" className="sm:col-span-2">
          {(id) => (
            <>
              <Input id={id} name="valor" inputMode="decimal" defaultValue={v.valor} disabled={valorTravado} required />
              {valorTravado && <p className="mt-1 text-xs text-areia-600">A cobrança já foi gerada, então o valor não muda.</p>}
            </>
          )}
        </Campo>
        <Campo rotulo="Rua" className="sm:col-span-4">
          {(id) => <Input id={id} name="logradouro" defaultValue={v.logradouro} maxLength={200} required />}
        </Campo>
        <Campo rotulo="Número" className="sm:col-span-1">
          {(id) => <Input id={id} name="numero" defaultValue={v.numero} maxLength={20} required />}
        </Campo>
        <Campo rotulo="CEP" className="sm:col-span-1">
          {(id) => <Input id={id} name="cep" inputMode="numeric" defaultValue={v.cep} maxLength={9} required />}
        </Campo>
        <Campo rotulo="Complemento" className="sm:col-span-2">
          {(id) => <Input id={id} name="complemento" defaultValue={v.complemento} maxLength={120} />}
        </Campo>
        <Campo rotulo="Bairro" className="sm:col-span-2">
          {(id) => <Input id={id} name="bairro" defaultValue={v.bairro} maxLength={120} required />}
        </Campo>
        <Campo rotulo="Referência" className="sm:col-span-2">
          {(id) => <Input id={id} name="referencia" defaultValue={v.referencia} maxLength={200} />}
        </Campo>
        <Campo rotulo="Observações da cliente" className="sm:col-span-6">
          {(id) => <Textarea id={id} name="observacoes" defaultValue={v.observacoes} maxLength={500} />}
        </Campo>
      </div>
      <p className="text-sm text-areia-600">
        A cidade ({cidade}) define o preço e as profissionais. Para mudá-la, cancele e peça um novo agendamento. Mudanças de
        horário, endereço ou valor são avisadas por e-mail.
      </p>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Salvando…" : "Salvar alterações"}
      </Button>
      {state?.erro && (
        <p role="alert" className="text-sm text-red-700">
          {state.erro}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-marinho-700">
          {state.ok}
        </p>
      )}
    </form>
  );
}
