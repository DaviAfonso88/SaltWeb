import { and, count, desc, eq, getTableColumns, type SQL } from "drizzle-orm";

import { PAGE_SIZE } from "@/components/painel/Pagination";
import { getDb } from "@/lib/db";
import { contactFollowups, users, visitors, type Visitor } from "@/lib/db/schema";
import type { OwnerFilter } from "@/lib/followup/options";
import { ownerWhere } from "@/lib/followup/queries";
import { searchWhere } from "@/lib/search/match";

import type { AgeGroup } from "./options";

export type VisitorStatus = Visitor["status"];
export const VISITOR_STATUSES: VisitorStatus[] = ["new", "contacted", "archived"];

/** Visitantes ainda sem contato (aviso no menu e no Dashboard). */
export async function countNewVisitors(): Promise<number> {
  const [{ total }] = await getDb().select({ total: count() }).from(visitors).where(eq(visitors.status, "new"));
  return total;
}

export async function listVisitors(params: { status?: VisitorStatus; group?: AgeGroup; owner?: OwnerFilter; userId: string; q?: string; page: number }) {
  const db = getDb();
  const filters: SQL[] = [];
  if (params.status) filters.push(eq(visitors.status, params.status));
  if (params.group) filters.push(eq(visitors.ageGroup, params.group));
  if (params.owner) filters.push(ownerWhere(params.owner, params.userId));
  if (params.q) filters.push(searchWhere(params.q, [visitors.name, visitors.neighborhood], [visitors.whatsapp]));
  const where = filters.length ? and(...filters) : undefined;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ ...getTableColumns(visitors), assigneeName: users.name, nextStep: contactFollowups.nextStep, followUpOn: contactFollowups.followUpOn })
      .from(visitors)
      .leftJoin(contactFollowups, eq(contactFollowups.visitorId, visitors.id))
      .leftJoin(users, eq(users.id, contactFollowups.assigneeId))
      .where(where)
      .orderBy(desc(visitors.createdAt))
      .limit(PAGE_SIZE)
      .offset((params.page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(visitors).leftJoin(contactFollowups, eq(contactFollowups.visitorId, visitors.id)).where(where),
  ]);
  return { rows, total };
}

export async function getVisitor(id: string) {
  const [row] = await getDb().select().from(visitors).where(eq(visitors.id, id)).limit(1);
  return row ?? null;
}
