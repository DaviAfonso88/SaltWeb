import { desc, eq } from "drizzle-orm";

import { can, type SessionUser } from "@/lib/auth/guard";
import { getDb } from "@/lib/db";
import { events, messages, participants, registrations, visitors } from "@/lib/db/schema";
import { listEventsFor } from "@/lib/events/panel";
import { sectionHref } from "@/lib/events/selection";
import { formatDate } from "@/lib/format";
import { registrationCancelled } from "@/lib/participants/queries";
import { normalizeKey } from "@/lib/text";
import { ageGroupLabel } from "@/lib/visitors/options";

import { searchWhere } from "./match";

// Busca geral: cada grupo só é consultado com a permissão da área. Nada aqui lê dados de saúde.

export const SEARCH_LIMIT = 10;

export type SearchHit = { id: string; title: string; detail: string; href: string; flag?: string };
export type SearchGroup = { key: string; label: string; hits: SearchHit[]; more: boolean; allHref?: string };

const group = (key: string, label: string, hits: SearchHit[], allHref?: string): SearchGroup => ({
  key,
  label,
  hits: hits.slice(0, SEARCH_LIMIT),
  more: hits.length > SEARCH_LIMIT,
  allHref,
});

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

export async function searchEverything(user: SessionUser, query: string): Promise<SearchGroup[]> {
  const db = getDb();
  const take = SEARCH_LIMIT + 1;
  const encoded = encodeURIComponent(query);

  const [eventHits, registrationHits, participantHits, visitorHits, messageHits] = await Promise.all([
    listEventsFor(user).then((list) => {
      const term = normalizeKey(query);
      return group(
        "eventos",
        "Eventos",
        list.filter((e) => normalizeKey(e.title).includes(term)).slice(0, take).map((e) => ({ id: e.id, title: e.title, detail: formatDate(e.startsAt), href: sectionHref("resumo", e.id) })),
      );
    }),
    can(user, "inscricoes.ver")
      ? db
          .select({ id: registrations.id, name: registrations.name, phone: registrations.phone, number: registrations.number, status: registrations.status, event: events.title })
          .from(registrations)
          .innerJoin(events, eq(events.id, registrations.eventId))
          .where(searchWhere(query, [registrations.name, registrations.email], [registrations.phone]))
          .orderBy(desc(registrations.createdAt))
          .limit(take)
          .then((rows) =>
            group(
              "inscricoes",
              "Inscrições",
              rows.map((r) => ({ id: r.id, title: r.name, detail: joined(r.event, `nº ${r.number}`, r.phone), href: `/painel/inscricoes/${r.id}`, flag: r.status === "cancelled" ? "Cancelada" : undefined })),
            ),
          )
      : null,
    can(user, "participantes.ver")
      ? db
          .select({ id: participants.id, name: participants.name, mobile: participants.mobile, church: participants.church, event: events.title, cancelled: registrationCancelled })
          .from(participants)
          .innerJoin(events, eq(events.id, participants.eventId))
          .where(searchWhere(query, [participants.name, participants.email], [participants.mobile, participants.whatsapp, participants.cpf]))
          .orderBy(desc(participants.createdAt))
          .limit(take)
          .then((rows) =>
            group(
              "participantes",
              "Participantes",
              rows.map((r) => ({ id: r.id, title: r.name, detail: joined(r.event, r.church, r.mobile), href: `/painel/participantes/${r.id}`, flag: r.cancelled ? "Inscrição cancelada" : undefined })),
            ),
          )
      : null,
    can(user, "visitantes.ver")
      ? db
          .select({ id: visitors.id, name: visitors.name, whatsapp: visitors.whatsapp, ageGroup: visitors.ageGroup, createdAt: visitors.createdAt })
          .from(visitors)
          .where(searchWhere(query, [visitors.name, visitors.neighborhood], [visitors.whatsapp]))
          .orderBy(desc(visitors.createdAt))
          .limit(take)
          .then((rows) =>
            group(
              "visitantes",
              "Visitantes",
              rows.map((r) => ({ id: r.id, title: r.name, detail: joined(ageGroupLabel(r.ageGroup), r.whatsapp, formatDate(r.createdAt)), href: `/painel/visitantes/${r.id}` })),
              `/painel/visitantes?q=${encoded}`,
            ),
          )
      : null,
    can(user, "mensagens.ver")
      ? db
          .select({ id: messages.id, name: messages.name, kind: messages.kind, whatsapp: messages.whatsapp, email: messages.email, createdAt: messages.createdAt })
          .from(messages)
          .where(searchWhere(query, [messages.name, messages.email, messages.body, messages.ministry], [messages.whatsapp]))
          .orderBy(desc(messages.createdAt))
          .limit(take)
          .then((rows) =>
            group(
              "mensagens",
              "Mensagens",
              rows.map((r) => ({ id: r.id, title: r.name, detail: joined(r.kind === "servir" ? "Quero servir" : "Contato", r.whatsapp ?? r.email, formatDate(r.createdAt)), href: `/painel/mensagens/${r.id}` })),
              `/painel/mensagens?q=${encoded}`,
            ),
          )
      : null,
  ]);

  return [registrationHits, participantHits, visitorHits, messageHits, eventHits].filter((g) => g !== null).filter((g) => g.hits.length);
}
