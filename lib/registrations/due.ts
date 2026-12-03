/** Módulo puro: vencimentos e atrasos. */
import type { RegistrationPayment } from "@/lib/db/schema";
import { todayInSaoPaulo } from "@/lib/format";

import { paymentInstallments, receivedCents } from "./payment";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type PaymentSchedule = {
  /** Primeiro vencimento do evento (AAAA-MM-DD); vazio = sem calendário automático. */
  firstDue: string;
  eventDate: string;
};

export function scheduleOf(event: { formConfig: Record<string, unknown>; startsAt: Date }): PaymentSchedule {
  const first = event.formConfig?.primeiroVencimento;
  return { firstDue: typeof first === "string" && DATE.test(first) ? first : "", eventDate: todayInSaoPaulo(event.startsAt) };
}

/** Mesmo dia nos meses seguintes; dia que não existe no mês vira o último dia dele. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/**
 * Vencimento de cada parcela (`null` = sem data). O definido à mão vale sempre. No calendário do evento, a primeira
 * parcela vence no primeiro dia de vencimento a partir da inscrição, as outras mês a mês, e nenhuma depois do começo
 * do evento. Parcelas no cartão são cobradas pela operadora: só têm data se alguém definir.
 */
export function dueDates(payment: RegistrationPayment | null, schedule: PaymentSchedule, registeredOn: string): (string | null)[] {
  const items = paymentInstallments(payment);
  const automatic = schedule.firstDue !== "" && payment?.plano !== "credito";
  let start = 0;
  if (automatic) while (start < 600 && addMonths(schedule.firstDue, start) < registeredOn) start += 1;
  const limit = schedule.eventDate > registeredOn ? schedule.eventDate : registeredOn;

  return items.map((item, i) => {
    if (item.vence) return item.vence;
    if (!automatic) return null;
    const due = addMonths(schedule.firstDue, start + i);
    return due < limit ? due : limit;
  });
}

export type Overdue = { cents: number; since: string; count: number };

/** O que já venceu e não entrou. Vence hoje ainda não é atraso. */
export function overdueOf(
  payment: RegistrationPayment | null,
  schedule: PaymentSchedule,
  createdAt: Date,
  today: string = todayInSaoPaulo(),
): Overdue | null {
  const dues = dueDates(payment, schedule, todayInSaoPaulo(createdAt));
  let cents = 0;
  let count = 0;
  let since = "";
  paymentInstallments(payment).forEach((item, i) => {
    const open = item.valorCentavos - receivedCents(item);
    const due = dues[i];
    if (open <= 0 || !due || due >= today) return;
    cents += open;
    count += 1;
    if (!since || due < since) since = due;
  });
  return cents ? { cents, since, count } : null;
}
