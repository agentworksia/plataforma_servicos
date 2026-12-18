// Horários de início permitidos por duração. Sem "server-only": o formulário de
// agendamento monta o seletor com isto, e a validação do servidor confere com o mesmo.

/** Diária de 4 h só em dois turnos: manhã (8 h às 12 h) ou tarde (13 h às 17 h). */
const TURNOS_4H = [8 * 60, 13 * 60];

/** Diárias de 6 h e 8 h ficam dentro do horário comercial, das 8 h às 18 h. */
const ABRE = 8 * 60;
const FECHA = 18 * 60;
const PASSO = 30;

/**
 * Inícios permitidos para a duração, em minutos desde 00:00. `null` = horário livre — é o
 * passeio do dog walker (30 min e 1 h), que não segue turno de diária.
 */
export function horariosPermitidos(duracaoMinutos: number): number[] | null {
  if (duracaoMinutos === 240) return TURNOS_4H;
  if (duracaoMinutos > 240) {
    const inicios: number[] = [];
    for (let m = ABRE; m + duracaoMinutos <= FECHA; m += PASSO) inicios.push(m);
    return inicios;
  }
  return null;
}

export function horarioPermitido(duracaoMinutos: number, inicioMin: number): boolean {
  const permitidos = horariosPermitidos(duracaoMinutos);
  return permitidos === null || permitidos.includes(inicioMin);
}

export const MENSAGEM_HORARIO: Record<"4h" | "comercial", string> = {
  "4h": "Diária de 4 horas é das 8h às 12h ou das 13h às 17h.",
  comercial: "Diárias de 6 e 8 horas começam e terminam dentro do horário comercial, das 8h às 18h.",
};
