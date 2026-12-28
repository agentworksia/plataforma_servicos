"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { marcarComoLida, responderConversa, type EstadoResposta } from "@/lib/admin/atendimento-actions";

const INTERVALO_MS = 10_000;

/** Busca mensagens novas enquanto a aba está à vista e marca como lida a conversa aberta. */
export function Sincroniza({ conversaId, naoLidas }: { conversaId: string | null; naoLidas: number }) {
  const router = useRouter();

  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const t = setInterval(atualizar, INTERVALO_MS);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [router]);

  useEffect(() => {
    if (conversaId && naoLidas > 0 && document.visibilityState === "visible") void marcarComoLida(conversaId);
  }, [conversaId, naoLidas]);

  return null;
}

/** Mantém a última mensagem à vista quando chega uma nova. */
export function RolaAteOFim({ ultima }: { ultima: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const caixa = ref.current?.parentElement;
    if (caixa) caixa.scrollTop = caixa.scrollHeight;
  }, [ultima]);
  return <div ref={ref} />;
}

export function CaixaDeResposta({ conversaId }: { conversaId: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoResposta, FormData>(responderConversa, undefined);
  const form = useRef<HTMLFormElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (estado?.enviada && campo.current) campo.current.value = "";
  }, [estado]);

  return (
    <form
      ref={form}
      // onSubmit no lugar de `action`: o React limparia o texto mesmo quando o envio falha.
      onSubmit={(e) => {
        e.preventDefault();
        if (enviando) return;
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
      className="border-t border-areia-200 p-3"
    >
      <input type="hidden" name="conversaId" value={conversaId} />
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor="texto">
          Sua resposta
        </label>
        <textarea
          ref={campo}
          id="texto"
          name="texto"
          rows={2}
          maxLength={4000}
          placeholder="Escreva a resposta"
          onKeyDown={(e) => {
            // No celular o Enter pula linha; no computador ele envia, e Shift+Enter pula linha.
            const teclado = window.matchMedia("(pointer: fine)").matches;
            if (e.key === "Enter" && !e.shiftKey && teclado && !e.nativeEvent.isComposing) {
              e.preventDefault();
              form.current?.requestSubmit();
            }
          }}
          className="min-w-0 flex-1 resize-none rounded-botao border border-areia-300 bg-white px-3 py-2 text-base text-areia-900 focus-visible:border-marinho-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho-600/25 sm:text-sm"
        />
        <Button type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar"}
        </Button>
      </div>
      {estado?.erro && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {estado.erro}
        </p>
      )}
    </form>
  );
}
