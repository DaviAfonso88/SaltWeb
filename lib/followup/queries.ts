import { and, arrayContains, asc, desc, eq, isNull, type SQL } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { contactFollowups, contactNotes, roles, users } from "@/lib/db/schema";

import { FOLLOWUP_PERMISSION, type FollowupKind, type OwnerFilter } from "./options";

const target = (kind: FollowupKind) => (kind === "visitor" ? contactFollowups.visitorId : contactFollowups.messageId);
const noteTarget = (kind: FollowupKind) => (kind === "visitor" ? contactNotes.visitorId : contactNotes.messageId);

/** Usuários ativos que podem ser responsáveis nesta área. */
export function listAssignees(kind: FollowupKind) {
  return getDb()
    .select({ id: users.id, name: users.name })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(eq(users.active, true), arrayContains(roles.permissions, [FOLLOWUP_PERMISSION[kind]])))
    .orderBy(asc(users.name));
}

export async function getFollowup(kind: FollowupKind, id: string) {
  const [row] = await getDb()
    .select({
      assigneeId: contactFollowups.assigneeId,
      assigneeName: users.name,
      nextStep: contactFollowups.nextStep,
      followUpOn: contactFollowups.followUpOn,
      updatedByLabel: contactFollowups.updatedByLabel,
      updatedAt: contactFollowups.updatedAt,
    })
    .from(contactFollowups)
    .leftJoin(users, eq(users.id, contactFollowups.assigneeId))
    .where(eq(target(kind), id))
    .limit(1);
  return row ?? null;
}

export type Followup = NonNullable<Awaited<ReturnType<typeof getFollowup>>>;

/** Anotações da equipe; a página só chama para quem gerencia a área. */
export function listContactNotes(kind: FollowupKind, id: string) {
  return getDb()
    .select({ id: contactNotes.id, body: contactNotes.body, author: contactNotes.authorLabel, createdAt: contactNotes.createdAt })
    .from(contactNotes)
    .where(eq(noteTarget(kind), id))
    .orderBy(desc(contactNotes.createdAt));
}

/** Filtro das listas por responsável (exige `leftJoin` com `contactFollowups`). */
export const ownerWhere = (owner: OwnerFilter, userId: string): SQL =>
  owner === "eu" ? eq(contactFollowups.assigneeId, userId) : isNull(contactFollowups.assigneeId);
