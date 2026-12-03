"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, fromZodError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { authorizeAction } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { contactFollowups, contactNotes, messages, visitors } from "@/lib/db/schema";
import { formatDay } from "@/lib/format";

import { FOLLOWUP_KINDS, FOLLOWUP_PERMISSION, NEXT_STEP_VALUES, nextStepLabel, type FollowupKind } from "./options";
import { listAssignees } from "./queries";

const idSchema = z.string().uuid();
const kindSchema = z.enum(FOLLOWUP_KINDS);
const LABEL: Record<FollowupKind, string> = { visitor: "visitante", message: "mensagem" };

const targetOf = (kind: FollowupKind, id: string) => (kind === "visitor" ? { visitorId: id } : { messageId: id });

async function nameOf(kind: FollowupKind, id: string): Promise<string | null> {
  const table = kind === "visitor" ? visitors : messages;
  const [row] = await getDb().select({ name: table.name }).from(table).where(eq(table.id, id)).limit(1);
  return row?.name ?? null;
}

const refresh = () => revalidatePath("/painel", "layout");

const followupSchema = z.object({
  assigneeId: z.union([z.literal(""), idSchema]).transform((v) => v || null),
  nextStep: z.union([z.literal(""), z.enum(NEXT_STEP_VALUES)]).transform((v) => v || null),
  followUpOn: z.union([z.literal(""), z.string().date("Data inválida.")]).transform((v) => v || null),
});

/** Quem cuida, qual é o próximo passo e quando retomar. */
export async function saveFollowup(kind: FollowupKind, id: string, input: { assigneeId: string; nextStep: string; followUpOn: string }): Promise<ActionResult> {
  if (!kindSchema.safeParse(kind).success) return fail("Dados inválidos.");
  const auth = await authorizeAction(FOLLOWUP_PERMISSION[kind]);
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return fail("Dados inválidos.");
  const parsed = followupSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  const { assigneeId, followUpOn } = parsed.data;
  const nextStep = kind === "visitor" ? parsed.data.nextStep : null;

  const name = await nameOf(kind, id);
  if (!name) return fail("Registro não encontrado.");
  const assignee = assigneeId ? (await listAssignees(kind)).find((u) => u.id === assigneeId) : null;
  if (assigneeId && !assignee) return fail("Essa pessoa não pode ser responsável por esta área.", { fieldErrors: { assigneeId: ["Escolha outra pessoa."] } });

  const values = { assigneeId, nextStep, followUpOn, updatedByLabel: auth.user.name };
  await getDb()
    .insert(contactFollowups)
    .values({ ...targetOf(kind, id), ...values })
    .onConflictDoUpdate({
      target: kind === "visitor" ? contactFollowups.visitorId : contactFollowups.messageId,
      set: { ...values, updatedAt: new Date() },
    });

  const details = [
    `responsável: ${assignee?.name ?? "ninguém"}`,
    kind === "visitor" ? `próximo passo: ${nextStepLabel(nextStep) ?? "—"}` : null,
    followUpOn ? `retomar em ${formatDay(followUpOn)}` : null,
  ].filter(Boolean);
  await logAudit({
    actor: auth.user,
    action: `${kind}.followup`,
    entityType: kind,
    entityId: id,
    summary: `Acompanhamento de ${LABEL[kind]} ${name}: ${details.join(", ")}`,
  });
  refresh();
  return ok(undefined, "Acompanhamento salvo.");
}

const noteSchema = z.string().trim().min(2, "Escreva a anotação.").max(1000, "Use no máximo 1000 caracteres.");

export async function addContactNote(kind: FollowupKind, id: string, body: string): Promise<ActionResult> {
  if (!kindSchema.safeParse(kind).success) return fail("Dados inválidos.");
  const auth = await authorizeAction(FOLLOWUP_PERMISSION[kind]);
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return fail("Dados inválidos.");
  const parsed = noteSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  const name = await nameOf(kind, id);
  if (!name) return fail("Registro não encontrado.");
  await getDb()
    .insert(contactNotes)
    .values({ ...targetOf(kind, id), body: parsed.data, authorId: auth.user.id, authorLabel: auth.user.name });
  refresh();
  return ok(undefined, "Anotação registrada.");
}

export async function deleteContactNote(kind: FollowupKind, noteId: string): Promise<ActionResult> {
  if (!kindSchema.safeParse(kind).success) return fail("Dados inválidos.");
  const auth = await authorizeAction(FOLLOWUP_PERMISSION[kind]);
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(noteId).success) return fail("Dados inválidos.");

  const db = getDb();
  const [note] = await db.select().from(contactNotes).where(eq(contactNotes.id, noteId)).limit(1);
  const targetId = kind === "visitor" ? note?.visitorId : note?.messageId;
  // A anotação precisa ser da área cuja permissão foi conferida.
  if (!note || !targetId) return fail("Anotação não encontrada.");
  await db.delete(contactNotes).where(eq(contactNotes.id, noteId));
  await logAudit({
    actor: auth.user,
    action: `${kind}.note_delete`,
    entityType: kind,
    entityId: targetId,
    // O texto não vai para a auditoria.
    summary: `Anotação excluída de ${LABEL[kind]} ${(await nameOf(kind, targetId)) ?? ""}`,
    metadata: { autor: note.authorLabel },
  });
  refresh();
  return ok(undefined, "Anotação excluída.");
}
