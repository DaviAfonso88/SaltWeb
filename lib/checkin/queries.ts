import { and, asc, count, eq, not } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { participantCheckins, participants, registrations } from "@/lib/db/schema";
import { pendingGuardian, registrationCancelled } from "@/lib/participants/queries";
import { paymentProgress } from "@/lib/registrations/payment";

// Lista de presença: nunca lê dados de saúde.

/** Quem é esperado no evento (inscrição cancelada fica de fora) e quem já chegou. */
export async function listAttendance(eventId: string, show: { guardians: boolean; payments: boolean }) {
  const rows = await getDb()
    .select({
      id: participants.id,
      number: participants.number,
      name: participants.name,
      pendingGuardian,
      payment: registrations.payment,
      arrivedAt: participantCheckins.checkedInAt,
      arrivedBy: participantCheckins.checkedInByLabel,
    })
    .from(participants)
    .leftJoin(participantCheckins, eq(participantCheckins.participantId, participants.id))
    .leftJoin(registrations, eq(registrations.id, participants.registrationId))
    .where(and(eq(participants.eventId, eventId), not(registrationCancelled)))
    .orderBy(asc(participants.nameKey), asc(participants.number));

  return rows.map(({ payment, pendingGuardian: missing, ...row }) => {
    const progress = show.payments ? paymentProgress(payment) : null;
    return {
      ...row,
      noGuardian: show.guardians && missing,
      unpaid: progress !== null && progress.totalCents > progress.paidCents,
    };
  });
}

export async function countAttendance(eventId: string) {
  const [row] = await getDb()
    .select({ expected: count(), arrived: count(participantCheckins.participantId) })
    .from(participants)
    .leftJoin(participantCheckins, eq(participantCheckins.participantId, participants.id))
    .where(and(eq(participants.eventId, eventId), not(registrationCancelled)));
  return row;
}

export async function getCheckIn(participantId: string) {
  const [row] = await getDb().select().from(participantCheckins).where(eq(participantCheckins.participantId, participantId)).limit(1);
  return row ?? null;
}
