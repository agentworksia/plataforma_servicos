"use client";

import { COMO_CONHECEU } from "@/lib/validation/cadastro-comum";
import { reduzirNoInput } from "@/lib/image";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Erro({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-red-600">{msg}</p> : null;
}

export function CampoComoConheceu({ valor, erro }: { valor: string; erro?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="comoConheceu">Como nos conheceu?</Label>
      {/* `key` remonta o select quando o servidor devolve o formulário com erro: o React
          reseta o form depois da action, e sem remontar a escolha voltava para "Selecione". */}
      <select
        key={valor}
        id="comoConheceu"
        name="comoConheceu"
        defaultValue={valor}
        required
        className="flex h-10 w-full rounded-botao border border-areia-300 bg-white px-3 text-sm text-areia-900 focus-visible:border-marinho-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho-600/25"
      >
        <option value="" disabled>
          Selecione
        </option>
        {COMO_CONHECEU.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Erro msg={erro} />
    </div>
  );
}

export function CampoComprovanteResidencia({ erro }: { erro?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="comprovanteResidencia">Comprovante de residência</Label>
      <Input
        id="comprovanteResidencia"
        name="comprovanteResidencia"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(ev) => reduzirNoInput(ev, 2000)}
        required
      />
      <p className="text-xs text-areia-500">
        Conta de luz, água, gás, internet ou telefone dos últimos 3 meses, em foto ou PDF. Acesso
        restrito à equipe da plataforma.
      </p>
      <Erro msg={erro} />
    </div>
  );
}
