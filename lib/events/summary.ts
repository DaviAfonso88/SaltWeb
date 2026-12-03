import { desc, eq, sum } from "drizzle-orm";

import { countAttendance } from "@/lib/checkin/queries";
import { describeEvent, type EventScope } from "@/lib/dashboard/queries";
import { getDb } from "@/lib/db";
import { eventExpenses, events, registrations } from "@/lib/db/schema";
import { hasFicha } from "@/lib/forms/ficha-config";
import { countPendingGuardians } from "@/lib/participants/queries";
import { overdueOf, scheduleOf } from "@/lib/registrations/due";
import { isSettled, paymentProgress, summarizePayments } from "@/lib/registrations/payment";

/** O que carregar, conforme as permissões de quem está vendo (a página confere; aqui não). */
export type SummaryScope = EventScope & { participants: boolean; attendance: boolean };

const RECENT = 5;

/** Leitura da aba Resumo. Nada daqui lê dados de saúde. */
export async function getEventSummary(eventId: string, scope: SummaryScope) {
  const db = getDb();
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) return null;

  const [rows, [spent], pendingGuardians, presence] = await Promise.all([
    scope.registrations || scope.stock || scope.money
      ? db
          .select({
            id: registrations.id,
            number: registrations.number,
            name: registrations.name,
            status: registrations.status,
            answers: registrations.answers,
            payment: registrations.payment,
            createdAt: registrations.createdAt,
          })
          .from(registrations)
          .where(eq(registrations.eventId, eventId))
          .orderBy(desc(registrations.createdAt))
      : [],
    scope.expenses
      ? db.select({ total: sum(eventExpenses.amountCents).mapWith(Number) }).from(eventExpenses).where(eq(eventExpenses.eventId, eventId))
      : [{ total: 0 }],
    scope.participants && hasFicha(event.formModel) ? countPendingGuardians(eventId) : 0,
    scope.attendance && hasFicha(event.formModel) ? countAttendance(eventId) : null,
  ]);

  const active = rows.filter((r) => r.status !== "cancelled");
  const payments = summarizePayments(rows);
  const schedule = scheduleOf(event);
  const late = active.flatMap((r) => overdueOf(r.payment, schedule, r.createdAt) ?? []);

  return {
    overview: describeEvent(event, rows, spent?.total ?? 0, scope),
    /** Pendências do evento; cada número só existe se a pessoa vê as inscrições. */
    todo: scope.registrations
      ? {
          pending: active.filter((r) => r.status === "pending").length,
          settledPending: active.filter((r) => r.status === "pending" && isSettled(r.payment)).length,
          unpaid: active.filter((r) => {
            const p = paymentProgress(r.payment);
            return p.totalCents > p.paidCents;
          }).length,
          unpaidCents: payments.pendingCents,
          overdue: late.length,
          overdueCents: late.reduce((total, o) => total + o.cents, 0),
          cancelledPaidCents: payments.cancelledPaidCents,
        }
      : null,
    pendingGuardians,
    presence,
    recent: scope.registrations ? active.slice(0, RECENT).map(({ id, number, name, createdAt }) => ({ id, number, name, createdAt })) : null,
  };
}
