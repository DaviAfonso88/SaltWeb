import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { events, registrations } from "@/lib/db/schema";
import { todayInSaoPaulo } from "@/lib/format";

import { overdueOf, scheduleOf } from "./due";

/** Inscrições com valor vencido, da mais antiga para a mais nova. Sem `eventId`: todos os eventos não arquivados. */
export async function listOverdue(eventId?: string) {
  const rows = await getDb()
    .select({
      id: registrations.id,
      number: registrations.number,
      name: registrations.name,
      phone: registrations.phone,
      payment: registrations.payment,
      createdAt: registrations.createdAt,
      eventId: events.id,
      eventTitle: events.title,
      formConfig: events.formConfig,
      startsAt: events.startsAt,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(
      and(
        ne(registrations.status, "cancelled"),
        isNotNull(registrations.payment),
        eventId ? inArray(events.id, [eventId]) : ne(events.publication, "archived"),
      ),
    );

  const today = todayInSaoPaulo();
  return rows
    .flatMap(({ formConfig, startsAt, payment, createdAt, ...row }) => {
      const overdue = overdueOf(payment, scheduleOf({ formConfig, startsAt }), createdAt, today);
      return overdue ? [{ ...row, ...overdue }] : [];
    })
    .toSorted((a, b) => a.since.localeCompare(b.since) || b.cents - a.cents);
}

export type OverdueRow = Awaited<ReturnType<typeof listOverdue>>[number];
