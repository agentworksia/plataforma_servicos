'use client';

// Logo viva da Prime Diárias para Next.js.
// Coloque logo-prime.js em /public/marca/ e este arquivo em seus componentes.
import { createElement, useEffect, useRef, useState } from 'react';
import Script from 'next/script';

type Props = {
  formato?: 'simbolo' | 'completo';
  fundo?: 'azul' | 'claro';
  estilo?: 'volume' | 'chapado';
  /** segundos até se limpar sozinha; 'nunca' = só com interação */
  espera?: number | 'nunca';
  interacao?: boolean;
  /** segundos limpa antes de sujar de novo; 0 = fica limpa */
  repetir?: number;
  /** caixa branca arredondada atrás da logo (só no fundo claro) */
  caixa?: boolean;
  className?: string;
  onLimpa?: () => void;
};

export function LogoPrime({
  formato = 'completo', fundo = 'claro', estilo = 'volume', espera = 6,
  interacao = true, repetir = 5, caixa = true, className, onLimpa,
}: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  const aviso = useRef(onLimpa);
  aviso.current = onLimpa;
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    setMontado(true);
    const el = raiz.current;
    const ouvir = () => aviso.current?.();
    el?.addEventListener('logo-limpa', ouvir);
    return () => el?.removeEventListener('logo-limpa', ouvir);
  }, []);

  return (
    <div
      ref={raiz}
      className={className}
      style={{
        aspectRatio: formato === 'completo' ? '5 / 2' : '1 / 1',
        ...(caixa && fundo === 'claro' ? { background: '#fff', borderRadius: 24, overflow: 'hidden' } : {}),
      }}
    >
      <Script src="/marca/logo-prime.js?v=2" strategy="afterInteractive" />
      {montado && createElement('logo-prime', {
        formato, fundo, estilo,
        espera: String(espera),
        interacao: interacao ? 'sim' : 'nao',
        repetir: String(repetir),
      })}
    </div>
  );
}
