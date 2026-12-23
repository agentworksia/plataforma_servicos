'use client';

// Logo viva da Prime Diárias para Next.js.
// Coloque logo-prime.js em /public/marca/ e este arquivo em seus componentes.
import { createElement, useEffect, useRef, useSyncExternalStore } from 'react';
import Script from 'next/script';

const semAssinatura = () => () => {};

type Props = {
  formato?: 'simbolo' | 'completo';
  fundo?: 'azul' | 'claro';
  estilo?: 'volume' | 'chapado';
  /** segundos até se limpar sozinha; 'nunca' = só com interação */
  espera?: number | 'nunca';
  interacao?: boolean;
  /** segundos limpa antes de sujar de novo; 0 = fica limpa */
  repetir?: number;
  className?: string;
  onLimpa?: () => void;
};

export function LogoPrime({
  formato = 'simbolo', fundo = 'azul', estilo = 'volume', espera = 6,
  interacao = true, repetir = 0, className, onLimpa,
}: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const aviso = useRef(onLimpa);
  // false no servidor e na hidratação, true logo depois: o elemento só existe no navegador.
  const montado = useSyncExternalStore(semAssinatura, () => true, () => false);

  useEffect(() => {
    aviso.current = onLimpa;
  }, [onLimpa]);

  useEffect(() => {
    const el = caixa.current;
    const ouvir = () => aviso.current?.();
    el?.addEventListener('logo-limpa', ouvir);
    return () => el?.removeEventListener('logo-limpa', ouvir);
  }, []);

  return (
    <div ref={caixa} className={className}>
      <Script src="/marca/logo-prime.js" strategy="afterInteractive" />
      {montado && createElement('logo-prime', {
        formato, fundo, estilo,
        espera: String(espera),
        interacao: interacao ? 'sim' : 'nao',
        repetir: String(repetir),
      })}
    </div>
  );
}
