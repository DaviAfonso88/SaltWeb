import { and, count, desc, eq, isNull, ne, sql } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { eventBudgets, eventExpenses, events, expenseReceipts } from "@/lib/db/schema";
import { normalizeKey } from "@/lib/text";

import { NO_CATEGORY } from "./options";

/** Gastos do evento (do mais recente para o mais antigo), orçamento, total por categoria e o que falta reembolsar. */
export async function listExpenses(eventId: string) {
  const db = getDb();
  const [found, [budget]] = await Promise.all([
    db
      .select({ expense: eventExpenses, receiptName: expenseReceipts.fileName })
      .from(eventExpenses)
      .leftJoin(expenseReceipts, eq(expenseReceipts.expenseId, eventExpenses.id))
      .where(eq(eventExpenses.eventId, eventId))
      .orderBy(desc(sql`coalesce(${eventExpenses.spentOn}, ${eventExpenses.createdAt}::date)`), desc(eventExpenses.createdAt)),
    db.select({ amountCents: eventBudgets.amountCents }).from(eventBudgets).where(eq(eventBudgets.eventId, eventId)).limit(1),
  ]);
  const rows = found.map((r) => ({ ...r.expense, receiptName: r.receiptName }));

  const categories = new Map<string, number>();
  // Quem pagou é texto livre: "Ana" e "ana " são a mesma pessoa.
  const owed = new Map<string, { name: string; cents: number; count: number }>();
  for (const r of rows) {
    const category = r.category ?? NO_CATEGORY;
    categories.set(category, (categories.get(category) ?? 0) + r.amountCents);
    if (!r.needsReimbursement || r.reimbursedAt) continue;
    const key = normalizeKey(r.paidBy ?? "");
    const person = owed.get(key) ?? { name: r.paidBy ?? "—", cents: 0, count: 0 };
    owed.set(key, { name: person.name, cents: person.cents + r.amountCents, count: person.count + 1 });
  }

  return {
    rows,
    totalCents: rows.reduce((sum, r) => sum + r.amountCents, 0),
    budgetCents: budget?.amountCents ?? null,
    byCategory: [...categories].map(([name, cents]) => ({ name, cents })).toSorted((a, b) => b.cents - a.cents),
    owed: [...owed.values()].toSorted((a, b) => b.cents - a.cents),
  };
}

export type ExpenseRow = Awaited<ReturnType<typeof listExpenses>>["rows"][number];

/** Reembolsos ainda não pagos, em eventos não arquivados. */
export async function getPendingReimbursements() {
  const [row] = await getDb()
    .select({
      total: count(),
      cents: sql<number>`coalesce(sum(${eventExpenses.amountCents}), 0)`.mapWith(Number),
      eventId: sql<string | null>`min(${eventExpenses.eventId}::text)`,
    })
    .from(eventExpenses)
    .innerJoin(events, eq(events.id, eventExpenses.eventId))
    .where(and(eq(eventExpenses.needsReimbursement, true), isNull(eventExpenses.reimbursedAt), ne(events.publication, "archived")));
  return { total: row.total, cents: row.cents, eventId: row.eventId };
}
