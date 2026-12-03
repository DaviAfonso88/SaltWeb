import { desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";

import type { SessionUser } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { events } from "@/lib/db/schema";

import { chooseEvent, EVENT_COOKIE, sectionsFor, type EventSection, type PanelEvent } from "./selection";

/** Todos os eventos, mais recentes primeiro, com o que o cabeçalho das telas de evento mostra. */
const listPanelEvents = cache(
  async (): Promise<PanelEvent[]> =>
    getDb()
      .select({
        id: events.id,
        slug: events.slug,
        title: events.title,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        locationName: events.locationName,
        publication: events.publication,
        formModel: events.formModel,
        registrationOpen: events.registrationOpen,
        registrationClosesAt: events.registrationClosesAt,
      })
      .from(events)
      .orderBy(desc(events.startsAt)),
);

/** Eventos em que a pessoa tem ao menos uma seção para abrir. */
export async function listEventsFor(user: SessionUser): Promise<PanelEvent[]> {
  return (await listPanelEvents()).filter((e) => sectionsFor(e, user.permissions).length > 0);
}

/**
 * Evento de uma tela de seção (Inscrições, Estoque, Gastos, Participantes): só considera os eventos que têm aquela
 * seção para esta pessoa. `event` é null quando nenhum tem.
 */
export async function pickEvent(user: SessionUser, section: EventSection, requested: string | undefined) {
  const all = await listEventsFor(user);
  const withSection = all.filter((e) => sectionsFor(e, user.permissions).includes(section));
  const remembered = (await cookies()).get(EVENT_COOKIE)?.value;
  return { events: all, event: chooseEvent(withSection, { requested, remembered }) };
}

export async function getEventFormConfig(eventId: string): Promise<Record<string, unknown>> {
  const [row] = await getDb().select({ formConfig: events.formConfig }).from(events).where(eq(events.id, eventId)).limit(1);
  return row?.formConfig ?? {};
}
