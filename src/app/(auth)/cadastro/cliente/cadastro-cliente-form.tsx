"use client";

import { useActionState, useState } from "react";
import { cadastroClienteAction, type FormState } from "@/lib/auth/actions";
import { CampoComoConheceu, CampoComprovanteResidencia } from "@/components/campos-cadastro";
import { Button } from "@/components/ui/button";
import { CampoEmail } from "@/components/ui/campo-email";
import { CampoSenha } from "@/components/ui/campo-senha";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Erro({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-red-600">{msg}</p> : null;
}

export function CadastroClienteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(cadastroClienteAction, undefined);
  const e = state?.errors ?? {};
  const raw = state?.values ?? {};
  const v = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const [tipo, setTipo] = useState<string>(v("tipo") || "PF");

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="nome">Nome completo</Label>
        <Input id="nome" name="nome" defaultValue={v("nome")} autoComplete="name" required />
        <Erro msg={e.nome?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email">E-mail</Label>
        <CampoEmail id="email" name="email" defaultValue={v("email")} autoComplete="email" required />
        <Erro msg={e.email?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="telefone">Celular / WhatsApp (com DDD)</Label>
        <Input id="telefone" name="telefone" type="tel" defaultValue={v("telefone")} autoComplete="tel" inputMode="tel" placeholder="41 99999-9999" required />
        <p className="text-xs text-areia-500">A Prime Diárias envia por este WhatsApp os avisos do seu agendamento. Você pode parar quando quiser.</p>
        <Erro msg={e.telefone?.[0]} />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-areia-800">Tipo de conta</legend>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="tipo" value="PF" checked={tipo === "PF"} onChange={() => setTipo("PF")} />
            Pessoa física
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="tipo" value="PJ" checked={tipo === "PJ"} onChange={() => setTipo("PJ")} />
            Empresa (PJ)
          </label>
        </div>
      </fieldset>

      {tipo === "PJ" && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="cnpj">CNPJ</Label>
            <Input id="cnpj" name="cnpj" defaultValue={v("cnpj")} placeholder="00.000.000/0000-00" inputMode="numeric" required />
            <Erro msg={e.cnpj?.[0]} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="razaoSocial">Razão social</Label>
            <Input id="razaoSocial" name="razaoSocial" defaultValue={v("razaoSocial")} required />
            <Erro msg={e.razaoSocial?.[0]} />
          </div>
        </>
      )}

      <CampoComprovanteResidencia erro={e.comprovanteResidencia?.[0]} />

      <CampoComoConheceu valor={v("comoConheceu")} erro={e.comoConheceu?.[0]} />

      <div className="space-y-1.5">
        <Label htmlFor="senha">Senha</Label>
        <CampoSenha id="senha" name="senha" autoComplete="new-password" required />
        <Erro msg={e.senha?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirmarSenha">Confirmar senha</Label>
        <CampoSenha id="confirmarSenha" name="confirmarSenha" autoComplete="new-password" required />
        <Erro msg={e.confirmarSenha?.[0]} />
      </div>

      <div className="space-y-1.5">
        <p className="rounded-botao border border-areia-200 bg-areia-50 p-3 text-sm leading-relaxed text-areia-700">
          As diaristas são <strong>profissionais autônomas</strong>, não funcionárias da plataforma.
          O serviço é contratado entre você e ela; a plataforma faz a ponte, organiza a agenda e
          cuida do pagamento.
        </p>
        <label className="flex items-start gap-2 text-sm text-areia-700">
          <input type="checkbox" name="aceiteTermos" className="mt-1" required />
          <span>
            Li e aceito os{" "}
            <a href="/termos" target="_blank" rel="noreferrer" className="text-marinho-700 underline">
              termos de uso
            </a>{" "}
            e a{" "}
            <a href="/privacidade" target="_blank" rel="noreferrer" className="text-marinho-700 underline">
              política de privacidade
            </a>{" "}
            (LGPD).
          </span>
        </label>
        <Erro msg={e.aceiteTermos?.[0]} />
      </div>

      {state?.message && <p className="text-sm text-red-600">{state.message}</p>}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Criando conta…" : "Criar conta"}
      </Button>
    </form>
  );
}
