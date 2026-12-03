"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, fromZodError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { authorizeAction } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { eventBudgets, eventExpenses, events, expenseReceipts } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/format";

import { EXPENSE_CATEGORIES } from "./options";
import { readReceipt, type Receipt } from "./receipt";

const idSchema = z.string().uuid();

/** Em reais, como o campo numérico envia ("35.90"). */
const moneySchema = z
  .string()
  .trim()
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100))
  .refine((cents) => Number.isInteger(cents) && cents > 0 && cents <= 100_000_000, "Informe um valor maior que zero.");

const expenseSchema = z
  .object({
    eventId: idSchema,
    id: z.union([z.literal(""), idSchema]),
    description: z.string().trim().min(2, "Descreva o gasto.").max(120, "Use no máximo 120 caracteres."),
    amount: moneySchema,
    category: z.union([z.literal(""), z.enum(EXPENSE_CATEGORIES)]).transform((v) => v || null),
    paidBy: z
      .string()
      .trim()
      .max(80, "Use no máximo 80 caracteres.")
      .transform((v) => v || null),
    spentOn: z
      .string()
      .trim()
      .refine((v) => v === "" || z.string().date().safeParse(v).success, "Data inválida.")
      .transform((v) => v || null),
    needsReimbursement: z.boolean(),
  })
  .refine((d) => !d.needsReimbursement || d.paidBy, { path: ["paidBy"], message: "Informe quem deve receber o reembolso." });

const refresh = () => revalidatePath("/painel", "layout");

/** Lança um gasto ou salva a edição de um (`id` preenchido), com o comprovante opcional. */
export async function saveExpense(_prev: ActionResult | undefined, formData: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("gastos.gerenciar");
  if (!auth.ok) return auth.result;

  const text = (key: string) => String(formData.get(key) ?? "");
  const parsed = expenseSchema.safeParse({
    eventId: text("eventId"),
    id: text("id"),
    description: text("description"),
    amount: text("amount"),
    category: text("category"),
    paidBy: text("paidBy"),
    spentOn: text("spentOn"),
    needsReimbursement: formData.get("needsReimbursement") === "on",
  });
  if (!parsed.success) return fromZodError(parsed.error);
  const { eventId, id, description, amount, category, paidBy, spentOn, needsReimbursement } = parsed.data;

  const upload = formData.get("receipt");
  let receipt: Receipt | null = null;
  if (upload instanceof File && upload.size > 0) {
    const read = await readReceipt(upload);
    if (!read.ok) return fail(read.error, { fieldErrors: { receipt: [read.error] } });
    receipt = read.receipt;
  }
  const removeReceipt = formData.get("removeReceipt") === "on";

  const values = { description, amountCents: amount, category, paidBy, spentOn, needsReimbursement };

  const result = await getDb().transaction(async (tx): Promise<ActionResult<{ id: string; summary: string }>> => {
    const [event] = await tx.select({ title: events.title }).from(events).where(eq(events.id, eventId)).limit(1);
    if (!event) return fail("Evento não encontrado.");

    let expenseId = id;
    let summary: string;
    if (!id) {
      const [created] = await tx
        .insert(eventExpenses)
        .values({ ...values, eventId, createdBy: auth.user.id, createdByLabel: auth.user.name })
        .returning({ id: eventExpenses.id });
      expenseId = created.id;
      summary = `Gasto lançado em ${event.title}: ${description} (${formatCurrency(amount)})`;
    } else {
      const [current] = await tx.select().from(eventExpenses).where(eq(eventExpenses.id, id)).limit(1).for("update");
      if (!current || current.eventId !== eventId) return fail("Gasto não encontrado.");
      // O reembolso foi feito sobre um valor e uma pessoa: mudar um deles esconderia diferença a pagar.
      if (current.reimbursedAt && (current.amountCents !== amount || current.paidBy !== paidBy || !needsReimbursement)) {
        return fail("Este gasto já foi reembolsado. Desfaça o reembolso antes de mudar o valor ou quem pagou.");
      }
      await tx.update(eventExpenses).set(values).where(eq(eventExpenses.id, id));
      const before = `${current.description} (${formatCurrency(current.amountCents)}, pago por ${current.paidBy ?? "—"})`;
      summary = `Gasto editado em ${event.title}: ${before} → ${description} (${formatCurrency(amount)}, pago por ${paidBy ?? "—"})`;
    }

    if (receipt) {
      await tx
        .insert(expenseReceipts)
        .values({ expenseId, ...receipt })
        .onConflictDoUpdate({ target: expenseReceipts.expenseId, set: { ...receipt, createdAt: new Date() } });
      if (id) summary += " · comprovante anexado";
    } else if (removeReceipt && id) {
      await tx.delete(expenseReceipts).where(eq(expenseReceipts.expenseId, expenseId));
      summary += " · comprovante removido";
    }
    return ok({ id: expenseId, summary });
  });
  if (!result.ok) return result;

  const { id: savedId, summary } = result.data!;
  await logAudit({ actor: auth.user, action: id ? "expense.update" : "expense.create", entityType: "expense", entityId: savedId, summary });
  refresh();
  return ok(undefined, id ? "Gasto atualizado." : "Gasto lançado.");
}

export async function setReimbursed(expenseId: string, done: boolean): Promise<ActionResult> {
  const auth = await authorizeAction("gastos.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(expenseId).success || typeof done !== "boolean") return fail("Dados inválidos.");

  const db = getDb();
  const [expense] = await db.select().from(eventExpenses).where(eq(eventExpenses.id, expenseId)).limit(1);
  if (!expense?.needsReimbursement) return fail("Este gasto não pede reembolso.");
  if (!!expense.reimbursedAt === done) return ok();

  await db
    .update(eventExpenses)
    .set({ reimbursedAt: done ? new Date() : null, reimbursedByLabel: done ? auth.user.name : null })
    .where(eq(eventExpenses.id, expenseId));
  await logAudit({
    actor: auth.user,
    action: "expense.reimbursement",
    entityType: "expense",
    entityId: expenseId,
    summary: `${done ? "Reembolso feito" : "Reembolso desfeito"}: ${expense.description} (${formatCurrency(expense.amountCents)}) para ${expense.paidBy}`,
  });
  refresh();
  return ok(undefined, done ? "Reembolso registrado." : "Reembolso desfeito.");
}

/** Orçamento do evento; valor vazio remove. */
export async function saveBudget(eventId: string, amount: string): Promise<ActionResult> {
  const auth = await authorizeAction("gastos.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(eventId).success || typeof amount !== "string") return fail("Dados inválidos.");
  let cents: number | null = null;
  if (amount.trim() !== "") {
    const parsed = moneySchema.safeParse(amount);
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    cents = parsed.data;
  }

  const db = getDb();
  const [event] = await db.select({ title: events.title }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) return fail("Evento não encontrado.");

  if (cents === null) {
    await db.delete(eventBudgets).where(eq(eventBudgets.eventId, eventId));
  } else {
    const row = { amountCents: cents, updatedByLabel: auth.user.name };
    await db
      .insert(eventBudgets)
      .values({ eventId, ...row })
      .onConflictDoUpdate({ target: eventBudgets.eventId, set: { ...row, updatedAt: new Date() } });
  }
  await logAudit({
    actor: auth.user,
    action: "expense.budget",
    entityType: "event",
    entityId: eventId,
    summary: cents === null ? `Orçamento removido de ${event.title}` : `Orçamento de ${event.title}: ${formatCurrency(cents)}`,
  });
  refresh();
  return ok(undefined, cents === null ? "Orçamento removido." : "Orçamento salvo.");
}

export async function deleteExpense(expenseId: string): Promise<ActionResult> {
  const auth = await authorizeAction("gastos.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(expenseId).success) return fail("Dados inválidos.");

  const [deleted] = await getDb()
    .delete(eventExpenses)
    .where(eq(eventExpenses.id, expenseId))
    .returning({ description: eventExpenses.description, amountCents: eventExpenses.amountCents });
  if (!deleted) return fail("Gasto não encontrado.");

  await logAudit({
    actor: auth.user,
    action: "expense.delete",
    entityType: "expense",
    entityId: expenseId,
    summary: `Gasto excluído: ${deleted.description} (${formatCurrency(deleted.amountCents)})`,
  });
  refresh();
  return ok(undefined, "Gasto excluído.");
}
