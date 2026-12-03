import { z } from "zod";

import { calculateAge, todayInSaoPaulo } from "@/lib/format";

// Data de nascimento das inscrições com ficha de saúde (acampamento e projetos).

/** Idade mínima aceita na inscrição. */
export const MIN_AGE = 10;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const birthDateField = z.string().regex(DATE, "Informe a data de nascimento.");

/** Mensagem de erro de uma data no formato AAAA-MM-DD, ou null se ela vale. */
export function birthDateProblem(value: string): string | null {
  const born = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(born.getTime()) || born.toISOString().slice(0, 10) !== value || value > todayInSaoPaulo()) return "Data de nascimento inválida.";
  const age = calculateAge(value);
  if (age < MIN_AGE) return `A idade mínima é ${MIN_AGE} anos.`;
  return age > 99 ? "Data de nascimento inválida." : null;
}
