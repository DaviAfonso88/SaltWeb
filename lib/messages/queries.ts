import { and, count, desc, eq, getTableColumns, isNotNull, isNull, ne, type SQL } from "drizzle-orm";

import { PAGE_SIZE } from "@/components/painel/Pagination";
import { getDb } from "@/lib/db";
import { contactFollowups, messages, users } from "@/lib/db/schema";
import type { OwnerFilter } from "@/lib/followup/options";
import { ownerWhere } from "@/lib/followup/queries";
import { searchWhere } from "@/lib/search/match";

export type MessageKind = (typeof messages.$inferSelect)["kind"];
export type MessageStatus = (typeof messages.$inferSelect)["status"];

export const MESSAGE_KINDS: MessageKind[] = ["contato", "servir"];

/** Em que pé está a resposta. Ler não tira a mensagem de "aguardando": só responder ou arquivar tira. */
export const MESSAGE_VIEWS = ["aguardando", "respondidas", "arquivadas"] as const;
export type MessageView = (typeof MESSAGE_VIEWS)[number];

const viewWhere = (view: MessageView): SQL => {
  if (view === "arquivadas") return eq(messages.status, "archived");
  return and(ne(messages.status, "archived"), view === "respondidas" ? isNotNull(messages.answeredAt) : isNull(messages.answeredAt)) as SQL;
};

/** Mensagens que ninguém respondeu ainda (aviso no menu). */
export async function countWaitingMessages(): Promise<number> {
  const [{ total }] = await getDb().select({ total: count() }).from(messages).where(viewWhere("aguardando"));
  return total;
}

export async function listMessages(params: { kind?: MessageKind; view?: MessageView; owner?: OwnerFilter; userId: string; q?: string; page: number }) {
  const db = getDb();
  const filters: SQL[] = [];
  if (params.kind) filters.push(eq(messages.kind, params.kind));
  if (params.view) filters.push(viewWhere(params.view));
  if (params.owner) filters.push(ownerWhere(params.owner, params.userId));
  if (params.q) filters.push(searchWhere(params.q, [messages.name, messages.email, messages.body, messages.ministry], [messages.whatsapp]));
  const where = filters.length ? and(...filters) : undefined;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ ...getTableColumns(messages), assigneeName: users.name, followUpOn: contactFollowups.followUpOn })
      .from(messages)
      .leftJoin(contactFollowups, eq(contactFollowups.messageId, messages.id))
      .leftJoin(users, eq(users.id, contactFollowups.assigneeId))
      .where(where)
      .orderBy(desc(messages.createdAt))
      .limit(PAGE_SIZE)
      .offset((params.page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(messages).leftJoin(contactFollowups, eq(contactFollowups.messageId, messages.id)).where(where),
  ]);
  return { rows, total };
}

export async function getMessage(id: string) {
  const [row] = await getDb().select().from(messages).where(eq(messages.id, id)).limit(1);
  return row ?? null;
}
