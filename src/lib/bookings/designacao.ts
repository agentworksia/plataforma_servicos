import { instanteDoServico } from "@/lib/format";

/** Horas que a profissional tem para recusar um serviço designado pelo admin. */
export const HORAS_PARA_RECUSAR = 3;

/**
 * Fim do prazo de recusa de um serviço designado.
 *
 * Três horas, mas nunca depois da hora em que o serviço começa: recusar um serviço que já
 * começou não devolve nada à fila, só deixa a cliente sem ninguém e sem aviso.
 *
 * Fica fora de `designacao-actions.ts` porque arquivo `"use server"` só pode exportar
 * função async — uma constante ali quebra o build.
 */
export function prazoDeRecusa(data: Date, inicioMin: number, agora = new Date()): Date {
  const tresHoras = new Date(agora.getTime() + HORAS_PARA_RECUSAR * 3_600_000);
  const inicio = instanteDoServico(data, inicioMin);
  return tresHoras < inicio ? tresHoras : inicio;
}
