import { and, count, eq, gte, inArray, isNotNull, isNull, lte, ne, not, or } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { contactFollowups, events, messages, participants, registrations, visitors } from "@/lib/db/schema";
import { getPendingReimbursements } from "@/lib/expenses/queries";
import { formatCurrency, todayInSaoPaulo } from "@/lib/format";
import { FICHA_MODELS } from "@/lib/forms/ficha-config";
import { pendingGuardian, registrationCancelled } from "@/lib/participants/queries";
import { isSettled } from "@/lib/registrations/payment";
import { listOverdue } from "@/lib/registrations/overdue";

import { startOfDay } from "./time";

/**
 * "O que fazer hoje": só o que espera uma ação, cada item com o atalho para resolver. Como o resto do Dashboard,
 * não confere permissão: a página diz o que a pessoa pode ver. Nada daqui lê dados de saúde.
 */
export type TodayScope = {
  userId: string;
  registrations: boolean;
  guardians: boolean;
  presence: boolean;
  visitors: boolean;
  messages: boolean;
  expenses: boolean;
};

export type TodayKind = "presence" | "mine" | "followup" | "overdue" | "guardian" | "message" | "visitor" | "registration" | "reimbursement";
export type TodayItem = { key: string; kind: TodayKind; title: string; detail: string; href: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const WEEK = 7 * 86_400_000;

/** Evento que ainda não terminou nem foi arquivado. */
function currentEvent() {
  const today = startOfDay(todayInSaoPaulo());
  return and(ne(events.publication, "archived"), or(gte(events.startsAt, today), and(isNotNull(events.endsAt), gte(events.endsAt, today))));
}

/** Eventos com lista de presença acontecendo hoje. */
async function presenceToday(): Promise<TodayItem[]> {
  const today = todayInSaoPaulo();
  const rows = await getDb()
    .select({ id: events.id, title: events.title, startsAt: events.startsAt })
    .from(events)
    .where(and(currentEvent(), inArray(events.formModel, [...FICHA_MODELS])));
  return rows
    .filter((e) => todayInSaoPaulo(e.startsAt) <= today)
    .map((e) => ({ key: `presence-${e.id}`, kind: "presence", title: `Hoje: ${e.title}`, detail: "Abrir a lista de presença", href: `/painel/presenca?evento=${e.id}` }));
}

async function overduePayments(): Promise<TodayItem[]> {
  const byEvent = new Map<string, { title: string; cents: number; total: number }>();
  for (const row of await listOverdue()) {
    const e = byEvent.get(row.eventId) ?? { title: row.eventTitle, cents: 0, total: 0 };
    byEvent.set(row.eventId, { title: e.title, cents: e.cents + row.cents, total: e.total + 1 });
  }
  return [...byEvent].map(([id, e]) => ({
    key: `overdue-${id}`,
    kind: "overdue",
    title: `${formatCurrency(e.cents)} em atraso`,
    detail: `${plural(e.total, "inscrição", "inscrições")} · ${e.title}`,
    href: `/painel/inscricoes?evento=${id}&ver=atrasados`,
  }));
}

async function pendingRegistrations(): Promise<TodayItem[]> {
  const rows = await getDb()
    .select({ eventId: events.id, title: events.title, payment: registrations.payment })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(and(eq(registrations.status, "pending"), currentEvent()));
  const byEvent = new Map<string, { title: string; total: number; paid: number }>();
  for (const row of rows) {
    const e = byEvent.get(row.eventId) ?? { title: row.title, total: 0, paid: 0 };
    byEvent.set(row.eventId, { title: e.title, total: e.total + 1, paid: e.paid + (isSettled(row.payment) ? 1 : 0) });
  }
  return [...byEvent].map(([id, e]) => ({
    key: `registration-${id}`,
    kind: "registration",
    title: plural(e.total, "inscrição pendente", "inscrições pendentes"),
    detail: [e.title, e.paid ? `${plural(e.paid, "já paga", "já pagas")}, só confirmar` : null].filter(Boolean).join(" · "),
    href: `/painel/inscricoes?evento=${id}&situacao=pending`,
  }));
}

async function missingGuardians(): Promise<TodayItem[]> {
  const rows = await getDb()
    .select({ eventId: events.id, title: events.title, total: count() })
    .from(participants)
    .innerJoin(events, eq(events.id, participants.eventId))
    .where(and(currentEvent(), inArray(events.formModel, [...FICHA_MODELS]), pendingGuardian, not(registrationCancelled)))
    .groupBy(events.id, events.title);
  return rows.map((r) => ({
    key: `guardian-${r.eventId}`,
    kind: "guardian",
    title: `${plural(r.total, "menor", "menores")} sem responsável`,
    detail: r.title,
    href: `/painel/participantes?evento=${r.eventId}&pendente=1`,
  }));
}

async function visitorItems(userId: string): Promise<TodayItem[]> {
  const db = getDb();
  const today = todayInSaoPaulo();
  const [waiting, due] = await Promise.all([
    db
      .select({ createdAt: visitors.createdAt, assigneeId: contactFollowups.assigneeId })
      .from(visitors)
      .leftJoin(contactFollowups, eq(contactFollowups.visitorId, visitors.id))
      .where(eq(visitors.status, "new")),
    db
      .select({ id: visitors.id, name: visitors.name, assigneeId: contactFollowups.assigneeId })
      .from(contactFollowups)
      .innerJoin(visitors, eq(visitors.id, contactFollowups.visitorId))
      .where(and(lte(contactFollowups.followUpOn, today), ne(visitors.status, "archived"))),
  ]);
  const late = waiting.filter((v) => v.createdAt.getTime() < Date.now() - WEEK).length;
  const unowned = waiting.filter((v) => !v.assigneeId).length;
  const mine = waiting.length ? waiting.filter((v) => v.assigneeId === userId).length : 0;

  const items: TodayItem[] = [];
  if (mine) items.push({ key: "mine-visitors", kind: "mine", title: `${plural(mine, "visitante", "visitantes")} esperando você`, detail: "Sem contato e sob sua responsabilidade", href: "/painel/visitantes?situacao=new&resp=eu" });
  items.push(...followups("visitantes", due, userId));
  if (waiting.length) {
    items.push({
      key: "visitors",
      kind: "visitor",
      title: `${plural(waiting.length, "visitante", "visitantes")} sem contato`,
      detail: [late ? `${late} há mais de 7 dias` : null, unowned ? `${unowned} sem responsável` : null].filter(Boolean).join(" · ") || "Chame no WhatsApp",
      href: "/painel/visitantes?situacao=new",
    });
  }
  return items;
}

async function messageItems(userId: string): Promise<TodayItem[]> {
  const db = getDb();
  const today = todayInSaoPaulo();
  const [waiting, due] = await Promise.all([
    db
      .select({ createdAt: messages.createdAt, assigneeId: contactFollowups.assigneeId })
      .from(messages)
      .leftJoin(contactFollowups, eq(contactFollowups.messageId, messages.id))
      .where(and(isNull(messages.answeredAt), ne(messages.status, "archived"))),
    db
      .select({ id: messages.id, name: messages.name, assigneeId: contactFollowups.assigneeId })
      .from(contactFollowups)
      .innerJoin(messages, eq(messages.id, contactFollowups.messageId))
      .where(and(lte(contactFollowups.followUpOn, today), ne(messages.status, "archived"))),
  ]);
  const late = waiting.filter((m) => m.createdAt.getTime() < Date.now() - WEEK).length;
  const mine = waiting.filter((m) => m.assigneeId === userId).length;

  const items: TodayItem[] = [];
  if (mine) items.push({ key: "mine-messages", kind: "mine", title: `${plural(mine, "mensagem", "mensagens")} esperando você`, detail: "Sem resposta e sob sua responsabilidade", href: "/painel/mensagens?situacao=aguardando&resp=eu" });
  items.push(...followups("mensagens", due, userId));
  if (waiting.length) {
    items.push({
      key: "messages",
      kind: "message",
      title: `${plural(waiting.length, "mensagem", "mensagens")} sem resposta`,
      detail: late ? `${late} há mais de 7 dias` : "Chegaram pelo site",
      href: "/painel/mensagens?situacao=aguardando",
    });
  }
  return items;
}

/** Datas de "retomar em" que chegaram: as minhas e as de ninguém, uma a uma (até 3); as dos outros ficam com eles. */
function followups(area: "visitantes" | "mensagens", due: { id: string; name: string; assigneeId: string | null }[], userId: string): TodayItem[] {
  return due
    .filter((d) => !d.assigneeId || d.assigneeId === userId)
    .slice(0, 3)
    .map((d) => ({
      key: `followup-${d.id}`,
      kind: "followup",
      title: `Retomar contato: ${d.name}`,
      detail: d.assigneeId ? "Está com você" : "Sem responsável",
      href: `/painel/${area}/${d.id}`,
    }));
}

async function reimbursements(): Promise<TodayItem[]> {
  const { total, cents, eventId } = await getPendingReimbursements();
  if (!total || !eventId) return [];
  return [{ key: "reimbursements", kind: "reimbursement", title: `${formatCurrency(cents)} a reembolsar`, detail: plural(total, "compra", "compras"), href: `/painel/gastos?evento=${eventId}` }];
}

/** Na ordem em que vale resolver. */
const ORDER: TodayKind[] = ["presence", "mine", "followup", "overdue", "guardian", "message", "visitor", "registration", "reimbursement"];

export async function listToday(scope: TodayScope): Promise<TodayItem[]> {
  const groups = await Promise.all([
    scope.presence ? presenceToday() : [],
    scope.registrations ? overduePayments() : [],
    scope.registrations ? pendingRegistrations() : [],
    scope.guardians ? missingGuardians() : [],
    scope.visitors ? visitorItems(scope.userId) : [],
    scope.messages ? messageItems(scope.userId) : [],
    scope.expenses ? reimbursements() : [],
  ]);
  return groups.flat().toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
