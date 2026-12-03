"use server";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, fromZodError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { authorizeAction, type SessionUser } from "@/lib/auth/guard";
import { getDb, type Tx } from "@/lib/db";
import { events, registrations } from "@/lib/db/schema";
import { formatCurrency, formatDay, todayInSaoPaulo } from "@/lib/format";
import { getFestaAvailability } from "@/lib/forms/availability";
import { festaConfigSchema, festaShortages, peopleCount, wantsValue } from "@/lib/forms/festa";
import { getFormModel } from "@/lib/forms/registry";
import { recordHistory } from "@/lib/history";

import {
  distributePayment,
  methodLabel,
  PAYMENT_METHODS,
  paymentInstallments,
  receivedCents,
  reopenInstallment,
  repricePayment,
  settleInstallment,
  type Installment,
  type Reprice,
} from "./payment";
import { MAX_BULK, type RegistrationStatus } from "./status";
import { submitRegistration } from "./submit";

const idSchema = z.string().uuid();
const STATUS_LABEL = { pending: "Pendente", confirmed: "Confirmada", cancelled: "Cancelada" } as const;

/**
 * Cancelada devolveu itens e vagas: ao reativar em evento Festa, diz o que falta para ela caber de novo.
 * Só vale dentro da transação que já tem a trava do evento.
 */
async function reactivationShortages(tx: Tx, registration: { eventId: string; answers: Record<string, unknown> }): Promise<string[]> {
  const [event] = await tx
    .select({ formModel: events.formModel, formConfig: events.formConfig })
    .from(events)
    .where(eq(events.id, registration.eventId))
    .limit(1);
  if (event?.formModel !== "festa") return [];
  return festaShortages(await getFestaAvailability(registration.eventId, event.formConfig, tx), registration.answers);
}

export async function setRegistrationStatus(registrationId: string, status: RegistrationStatus): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success || !(status in STATUS_LABEL)) return fail("Dados inválidos.");

  const db = getDb();
  const result = await db.transaction(async (tx): Promise<ActionResult<string>> => {
    const [found] = await tx
      .select({ eventId: registrations.eventId })
      .from(registrations)
      .where(eq(registrations.id, registrationId))
      .limit(1);
    if (!found) return fail("Inscrição não encontrada.");
    // Mesma trava da inscrição pública: o estoque não muda enquanto conferimos.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${found.eventId}))`);

    const [current] = await tx.select().from(registrations).where(eq(registrations.id, registrationId)).for("update");
    if (!current) return fail("Inscrição não encontrada.");
    if (current.status === status) return ok(current.name);

    if (current.status === "cancelled") {
      const missing = await reactivationShortages(tx, current);
      if (missing.length) {
        return fail(`Não há o suficiente de: ${missing.join(", ")}. Aumente a quantidade no evento ou edite a inscrição antes de reativar.`);
      }
    }

    await tx.update(registrations).set({ status, updatedAt: new Date() }).where(eq(registrations.id, registrationId));
    await recordHistory(tx, {
      entityType: "registration",
      entityId: registrationId,
      actor: auth.user,
      changes: [{ field: "Situação", old: STATUS_LABEL[current.status], new: STATUS_LABEL[status] }],
    });
    return ok(current.name);
  });
  if (!result.ok) return result;

  await logAudit({
    actor: auth.user,
    action: "registration.status",
    entityType: "registration",
    entityId: registrationId,
    summary: `Inscrição de ${String(result.data)} → ${STATUS_LABEL[status]}`,
  });
  refreshRegistrationPages();
  return ok(undefined, "Situação atualizada.");
}

/**
 * Muda a situação de várias inscrições do mesmo evento de uma vez. Reativar passa pela mesma conferência de vagas,
 * uma a uma, na ordem de inscrição; as que não couberem ficam como estavam e voltam na mensagem.
 */
export async function setRegistrationsStatus(eventId: string, registrationIds: string[], status: RegistrationStatus): Promise<ActionResult<{ changed: number; skipped: number }>> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  const ids = z.array(idSchema).min(1).max(MAX_BULK).safeParse(registrationIds);
  if (!idSchema.safeParse(eventId).success || !ids.success || !(status in STATUS_LABEL)) return fail("Dados inválidos.");

  const { title, changed, skipped } = await getDb().transaction(async (tx) => {
    // Mesma trava da inscrição pública: o estoque não muda enquanto conferimos.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${eventId}))`);
    const [event] = await tx.select({ title: events.title }).from(events).where(eq(events.id, eventId)).limit(1);
    // Só as do evento informado: um id de outro evento é ignorado.
    const rows = await tx
      .select()
      .from(registrations)
      .where(and(eq(registrations.eventId, eventId), inArray(registrations.id, ids.data)))
      .orderBy(asc(registrations.number))
      .for("update");

    const changed: number[] = [];
    const skipped: { number: number; name: string }[] = [];
    for (const row of rows) {
      if (row.status === status) continue;
      if (row.status === "cancelled" && (await reactivationShortages(tx, row)).length) {
        skipped.push({ number: row.number, name: row.name });
        continue;
      }
      await tx.update(registrations).set({ status, updatedAt: new Date() }).where(eq(registrations.id, row.id));
      await recordHistory(tx, {
        entityType: "registration",
        entityId: row.id,
        actor: auth.user,
        changes: [{ field: "Situação", old: STATUS_LABEL[row.status], new: STATUS_LABEL[status] }],
      });
      changed.push(row.number);
    }
    return { title: event?.title ?? "", changed, skipped };
  });

  if (changed.length) {
    await logAudit({
      actor: auth.user,
      action: "registration.status_bulk",
      entityType: "event",
      entityId: eventId,
      summary: `${changed.length} ${changed.length === 1 ? "inscrição" : "inscrições"} → ${STATUS_LABEL[status]}: ${title}`,
      metadata: { status, numbers: changed },
    });
    refreshRegistrationPages();
  }

  const names = skipped.map((s) => `${s.name} (nº ${s.number})`).join(", ");
  if (!changed.length && skipped.length) return fail(`Não há itens ou vagas suficientes para reativar: ${names}.`);
  const done = changed.length
    ? `${changed.length} ${changed.length === 1 ? "inscrição atualizada" : "inscrições atualizadas"}.`
    : "As inscrições escolhidas já estavam nessa situação.";
  return ok({ changed: changed.length, skipped: skipped.length }, skipped.length ? `${done} Sem itens ou vagas para reativar: ${names}.` : done);
}

type PaymentChange = {
  parcelas: Installment[];
  history: { field: string; old: string; new: string };
  summary: string;
  message: string;
};

/**
 * Muda as parcelas de uma inscrição: grava, registra histórico e auditoria. A linha fica travada porque as parcelas
 * moram num campo só e duas baixas ao mesmo tempo apagariam uma a outra. `change` devolve o erro, `null` quando não
 * há o que mudar, ou a mudança.
 */
async function changePayment(
  registrationId: string,
  actor: SessionUser,
  action: string,
  change: (items: Installment[], name: string) => PaymentChange | string | null,
): Promise<ActionResult> {
  const result = await getDb().transaction(async (tx): Promise<ActionResult<PaymentChange | null>> => {
    const [current] = await tx.select().from(registrations).where(eq(registrations.id, registrationId)).limit(1).for("update");
    if (!current?.payment) return fail("Inscrição sem pagamento.");
    // À vista e contribuição em valor não têm parcelas gravadas: a parcela única é gravada na primeira mudança.
    const next = change(paymentInstallments(current.payment), current.name);
    if (next === null) return ok(null);
    if (typeof next === "string") return fail(next);
    await tx
      .update(registrations)
      .set({ payment: { ...current.payment, parcelas: next.parcelas }, updatedAt: new Date() })
      .where(eq(registrations.id, registrationId));
    await recordHistory(tx, { entityType: "registration", entityId: registrationId, actor, changes: [next.history] });
    return ok(next);
  });
  if (!result.ok) return result;
  if (!result.data) return ok();

  await logAudit({ actor, action, entityType: "registration", entityId: registrationId, summary: result.data.summary });
  refreshRegistrationPages();
  return ok(undefined, result.data.message);
}

const describeInstallment = (item: Installment) => {
  if (item.pago) return "Paga";
  const received = receivedCents(item);
  return received ? `Parcial (${formatCurrency(received)})` : "Em aberto";
};

const installmentName = (items: Installment[], index: number) =>
  items.length === 1 ? `Pagamento (${items[index].rotulo})` : `Parcela ${items[index].rotulo}`;

const installmentIndex = (value: number) => Number.isInteger(value) && value >= 0;

/** Baixa do que falta na parcela (`paid`) ou estorno de tudo o que entrou nela. */
export async function setInstallmentPaid(registrationId: string, index: number, paid: boolean): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success || !installmentIndex(index) || typeof paid !== "boolean") return fail("Dados inválidos.");

  return changePayment(registrationId, auth.user, "registration.installment", (items, name) => {
    const item = items[index];
    if (!item) return "Parcela não encontrada.";
    if (paid ? item.pago : !receivedCents(item)) return null;
    const next = paid ? settleInstallment(item, { forma: null, em: todayInSaoPaulo(), por: auth.user.name }) : reopenInstallment(item);
    const label = installmentName(items, index);
    return {
      parcelas: items.map((p, i) => (i === index ? next : p)),
      history: { field: label, old: describeInstallment(item), new: describeInstallment(next) },
      summary: `${label} de ${name}: ${paid ? "paga" : `estorno de ${formatCurrency(receivedCents(item))}`}`,
      message: paid ? "Baixa registrada." : "Pagamento estornado.",
    };
  });
}

const paymentSchema = z.object({
  /** Em reais, como o campo numérico envia ("35.90"). */
  amount: z
    .string()
    .trim()
    .transform((v) => Math.round(Number(v.replace(",", ".")) * 100))
    .refine((cents) => Number.isInteger(cents) && cents > 0, "Informe um valor maior que zero."),
  method: z.enum(PAYMENT_METHODS.map((m) => m.value) as [string, ...string[]], { message: "Escolha a forma de pagamento." }),
  date: z
    .string()
    .date("Data inválida.")
    .refine((d) => d <= todayInSaoPaulo(), "A data não pode ser no futuro."),
});

/** Registra um valor recebido (inteiro ou parcial): entra nas parcelas em aberto, da primeira para a última. */
export async function registerPayment(registrationId: string, input: { amount: string; method: string; date: string }): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success) return fail("Dados inválidos.");
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  const { amount, method, date } = parsed.data;

  return changePayment(registrationId, auth.user, "registration.payment", (items, name) => {
    const total = items.reduce((sum, p) => sum + p.valorCentavos, 0);
    const before = items.reduce((sum, p) => sum + receivedCents(p), 0);
    if (before >= total) return "Esta inscrição já está quitada.";
    const parcelas = distributePayment(items, amount, { forma: method, em: date, por: auth.user.name });
    if (!parcelas) return `O valor passa do que falta (${formatCurrency(total - before)}).`;
    const how = `${methodLabel(method)}, ${formatDay(date)}`;
    return {
      parcelas,
      history: { field: "Recebido", old: formatCurrency(before), new: `${formatCurrency(before + amount)} (+${formatCurrency(amount)}, ${how})` },
      summary: `Pagamento de ${formatCurrency(amount)} (${how}) de ${name}`,
      message: before + amount >= total ? "Pagamento registrado. A inscrição está quitada." : "Pagamento registrado.",
    };
  });
}

/** Vencimento definido à mão para uma parcela; vazio volta ao calendário do evento. */
export async function setInstallmentDue(registrationId: string, index: number, date: string): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success || !installmentIndex(index)) return fail("Dados inválidos.");
  if (date !== "" && !z.string().date().safeParse(date).success) return fail("Data inválida.");

  return changePayment(registrationId, auth.user, "registration.due", (items, name) => {
    const item = items[index];
    if (!item) return "Parcela não encontrada.";
    if ((item.vence ?? "") === date) return null;
    const label = installmentName(items, index);
    const show = (d: string) => (d ? formatDay(d) : "calendário do evento");
    return {
      parcelas: items.map((p, i) => (i === index ? { ...p, vence: date || undefined } : p)),
      history: { field: `Vencimento · ${label}`, old: show(item.vence ?? ""), new: show(date) },
      summary: `Vencimento de ${label} de ${name}: ${show(date)}`,
      message: "Vencimento atualizado.",
    };
  });
}

export async function deleteRegistration(registrationId: string): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success) return fail("Dados inválidos.");

  const db = getDb();
  const [current] = await db
    .select({ name: registrations.name, number: registrations.number })
    .from(registrations)
    .where(eq(registrations.id, registrationId))
    .limit(1);
  if (!current) return fail("Inscrição não encontrada.");

  await db.delete(registrations).where(eq(registrations.id, registrationId));
  await logAudit({
    actor: auth.user,
    action: "registration.delete",
    entityType: "registration",
    entityId: registrationId,
    summary: `Inscrição nº ${current.number} excluída (${current.name})`,
  });
  refreshRegistrationPages();
  return ok(undefined, "Inscrição excluída.");
}

/**
 * Exclui todas as inscrições de um evento (qualquer situação). Os cadastros em Participantes e as
 * fichas de saúde ficam: o banco só desfaz o vínculo com a inscrição.
 */
export async function deleteAllRegistrations(eventId: string): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(eventId).success) return fail("Dados inválidos.");

  const db = getDb();
  const result = await db.transaction(async (tx): Promise<ActionResult<{ title: string; total: number }>> => {
    const [event] = await tx.select({ title: events.title }).from(events).where(eq(events.id, eventId)).limit(1);
    if (!event) return fail("Evento não encontrado.");
    // Mesma trava da inscrição pública: nada entra no evento enquanto a exclusão acontece.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${eventId}))`);
    const deleted = await tx.delete(registrations).where(eq(registrations.eventId, eventId)).returning({ id: registrations.id });
    return ok({ title: event.title, total: deleted.length });
  });
  if (!result.ok) return result;

  const { title, total } = result.data as { title: string; total: number };
  if (!total) return fail("Este evento não tem inscrições.");

  await logAudit({
    actor: auth.user,
    action: "registration.delete_all",
    entityType: "event",
    entityId: eventId,
    summary: `${total} ${total === 1 ? "inscrição excluída" : "inscrições excluídas"} de uma vez: ${title}`,
    metadata: { total },
  });
  refreshRegistrationPages();
  return ok(undefined, total === 1 ? "1 inscrição excluída." : `${total} inscrições excluídas.`);
}

/** Uma inscrição mexe em várias telas (lista, resumo do evento, estoque, gastos, participantes e Dashboard). */
function refreshRegistrationPages() {
  revalidatePath("/painel", "layout");
}

/** Inscrição lançada pela equipe (evento Festa), mesmo com o formulário público fechado. */
export async function createFestaRegistration(
  eventId: string,
  input: { nome: string; telefone: string; email?: string; respostas: unknown },
): Promise<ActionResult<{ id: string }>> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(eventId).success) return fail("Dados inválidos.");

  const [event] = await getDb()
    .select({ slug: events.slug, title: events.title, formModel: events.formModel })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || event.formModel !== "festa") return fail("Evento não encontrado ou sem formulário Confraternização.");

  const result = await submitRegistration(event.slug, input, { fromPanel: true });
  if (!result.ok) {
    switch (result.error) {
      case "validacao":
        return fail("Confira os campos destacados.", {
          fieldErrors: Object.fromEntries(Object.entries(result.fieldErrors).map(([k, v]) => [k.replace(/^respostas\./, ""), v])),
        });
      case "sem_vagas":
        return fail(`Não há o suficiente de: ${result.itens.join(", ")}.`);
      case "duplicada":
        return fail("Já existe uma inscrição com este nome e telefone neste evento (pode estar cancelada). Abra e edite a existente.");
      default:
        return fail("Não foi possível criar a inscrição neste evento.");
    }
  }

  await logAudit({
    actor: auth.user,
    action: "registration.create",
    entityType: "registration",
    entityId: result.id,
    summary: `Inscrição nº ${result.summary.numero} lançada pelo painel: ${input.nome.trim()} (${event.title})`,
  });
  refreshRegistrationPages();
  return ok({ id: result.id }, `Inscrição nº ${result.summary.numero} criada.`);
}

/** Troca itens, valor, acompanhantes e demais respostas de uma inscrição de evento Festa. */
export async function updateFestaRegistration(registrationId: string, input: unknown): Promise<ActionResult> {
  const auth = await authorizeAction("inscricoes.gerenciar");
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(registrationId).success) return fail("Dados inválidos.");

  const db = getDb();
  const result = await db.transaction(async (tx): Promise<ActionResult<{ name: string; changed: boolean }>> => {
    const [found] = await tx
      .select({ eventId: registrations.eventId })
      .from(registrations)
      .where(eq(registrations.id, registrationId))
      .limit(1);
    if (!found) return fail("Inscrição não encontrada.");
    // Mesma trava da inscrição pública: o estoque não muda enquanto conferimos.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${found.eventId}))`);

    const [[current], [event]] = await Promise.all([
      tx.select().from(registrations).where(eq(registrations.id, registrationId)).for("update"),
      tx.select().from(events).where(eq(events.id, found.eventId)).limit(1),
    ]);
    const model = getFormModel(event?.formModel);
    if (!current || !event || model?.id !== "festa") return fail("Só inscrições de eventos de confraternização podem ser editadas aqui.");

    // Quem já contribuía com pagamento (ou já não contribuía) pode continuar assim, mesmo que o evento tenha deixado de oferecer.
    const formConfig = {
      ...event.formConfig,
      ...(wantsValue(current.answers) ? { aceitaValor: true } : null),
      ...(current.answers.observacao === "nao_consigo" ? { aceitaNaoContribuir: true } : null),
    };
    const parsed = model.parseAnswers(formConfig, input ?? {});
    if (!parsed.success) return fromZodError(parsed.error);
    // Passa pelo JSON para descartar campos indefinidos, como o banco guardaria.
    const answers = JSON.parse(JSON.stringify(parsed.data)) as Record<string, unknown>;

    if (current.status !== "cancelled") {
      const availability = await getFestaAvailability(event.id, event.formConfig, tx, registrationId);
      const missing = festaShortages(availability, answers, current.answers);
      if (missing.length) return fail(`Não há o suficiente de: ${missing.join(", ")}.`);
    }

    // O valor só é refeito se mudou o que a pessoa paga: trocar um item não aplica um preço novo do evento.
    const { valorPorPessoa } = festaConfigSchema.parse(event.formConfig);
    const priceChanged =
      wantsValue(current.answers) !== wantsValue(answers) || (valorPorPessoa && peopleCount(current.answers) !== peopleCount(answers));
    const repriced: Reprice = priceChanged
      ? repricePayment(current.payment, model.price(event.formConfig, answers, todayInSaoPaulo(new Date())))
      : { ok: true, payment: current.payment };
    if (!repriced.ok) {
      return fail(`Já foram recebidos ${formatCurrency(repriced.paidCents)}. Reabra o pagamento antes de baixar o valor.`);
    }

    const columns = model.columns(event.formConfig);
    const changes = columns
      .map((c) => ({ field: c.header, old: c.value(current.answers, current.payment), new: c.value(answers, repriced.payment) }))
      .filter((c) => c.old !== c.new);
    if (!changes.length) return ok({ name: current.name, changed: false });

    await tx
      .update(registrations)
      .set({
        answers,
        payment: repriced.payment,
        amountCents: repriced.payment?.valorFinalCentavos ?? 0,
        updatedAt: new Date(),
      })
      .where(eq(registrations.id, registrationId));
    await recordHistory(tx, { entityType: "registration", entityId: registrationId, actor: auth.user, changes });
    return ok({ name: current.name, changed: true });
  });
  if (!result.ok) return result;

  const { name, changed } = result.data!;
  if (!changed) return ok(undefined, "Nada mudou.");
  await logAudit({
    actor: auth.user,
    action: "registration.update",
    entityType: "registration",
    entityId: registrationId,
    summary: `Inscrição de ${name} editada`,
  });
  refreshRegistrationPages();
  return ok(undefined, "Inscrição atualizada.");
}
