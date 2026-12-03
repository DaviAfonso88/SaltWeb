"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { authorizeAnyAction } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { participantCheckins, participants, registrations } from "@/lib/db/schema";
import { recordHistory } from "@/lib/history";

import { CHECKIN_MARK } from "./permissions";

/** Marca ou desfaz a chegada. Marcar duas vezes (dois celulares na porta) mantém o primeiro horário. */
export async function setCheckIn(participantId: string, present: boolean): Promise<ActionResult> {
  const auth = await authorizeAnyAction(CHECKIN_MARK);
  if (!auth.ok) return auth.result;
  if (!z.string().uuid().safeParse(participantId).success || typeof present !== "boolean") return fail("Dados inválidos.");

  const result = await getDb().transaction(async (tx): Promise<ActionResult> => {
    const [person] = await tx
      .select({ name: participants.name, status: registrations.status })
      .from(participants)
      .leftJoin(registrations, eq(registrations.id, participants.registrationId))
      .where(eq(participants.id, participantId))
      .limit(1);
    if (!person) return fail("Participante não encontrado.");
    if (present && person.status === "cancelled") return fail("A inscrição desta pessoa foi cancelada.");

    const changed = present
      ? await tx
          .insert(participantCheckins)
          .values({ participantId, checkedInBy: auth.user.id, checkedInByLabel: auth.user.name })
          .onConflictDoNothing()
          .returning({ id: participantCheckins.participantId })
      : await tx.delete(participantCheckins).where(eq(participantCheckins.participantId, participantId)).returning({ id: participantCheckins.participantId });
    if (changed.length) {
      const label = (arrived: boolean) => (arrived ? "Chegou" : "Não marcada");
      await recordHistory(tx, {
        entityType: "participant",
        entityId: participantId,
        actor: { id: auth.user.id, name: auth.user.name },
        changes: [{ field: "Presença", old: label(!present), new: label(present) }],
      });
    }
    return ok(undefined, present ? `Chegada de ${person.name} registrada.` : `Chegada de ${person.name} desfeita.`);
  });
  if (result.ok) revalidatePath("/painel", "layout");
  return result;
}
