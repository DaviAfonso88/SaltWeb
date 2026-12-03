import Link from "next/link";

import { LinkTabs } from "@/components/painel/LinkTabs";
import { PUBLICATION_STATUS, StatusBadge } from "@/components/painel/StatusBadge";
import { can, type SessionUser } from "@/lib/auth/guard";
import { countdown } from "@/lib/dashboard/time";
import { isCurrentEvent, isRegistrationOpen, SECTION_LABEL, sectionHref, sectionsFor, type EventSection, type PanelEvent } from "@/lib/events/selection";
import { describeEventDates, formatDate } from "@/lib/format";

import { DateTile } from "./DateTile";
import { EventSwitcher, type SwitcherGroup } from "./EventSwitcher";
import { RememberEvent } from "./RememberEvent";

/** Cabeçalho comum das telas de um evento: de qual evento se trata, em que pé ele está e as seções que a pessoa pode abrir. */
export function EventHeader({ user, events, event, section }: { user: SessionUser; events: PanelEvent[]; event: PanelEvent; section: EventSection }) {
  const date = describeEventDates(event.startsAt, event.endsAt);
  const current = isCurrentEvent(event);
  const publication = PUBLICATION_STATUS[event.publication];
  const open = isRegistrationOpen(event);

  // Trocar de evento mantém a seção; se o outro evento não a tem, vai para o resumo dele.
  const item = (e: PanelEvent) => ({
    id: e.id,
    title: e.title,
    date: formatDate(e.startsAt),
    href: sectionHref(sectionsFor(e, user.permissions).includes(section) ? section : "resumo", e.id),
  });
  const listed = events.filter((e) => e.publication !== "archived");
  const coming = listed.filter((e) => isCurrentEvent(e)).toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const groups: SwitcherGroup[] = [
    { label: "Próximos", items: coming.map(item) },
    { label: "Já aconteceram", items: listed.filter((e) => !isCurrentEvent(e)).map(item) },
    { label: "Arquivados", items: events.filter((e) => e.publication === "archived").map(item) },
  ].filter((g) => g.items.length);

  return (
    <>
      <RememberEvent id={event.id} />
      {can(user, "eventos.gerenciar") ? (
        <Link href="/painel/eventos" className="mb-2 inline-flex min-h-11 items-center text-sm font-semibold text-purple hover:text-purple-dark">
          ← Todos os eventos
        </Link>
      ) : null}
      <header className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-4">
          <DateTile startsAt={event.startsAt} endsAt={event.endsAt} />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              {event.title}
              <span className="sr-only">: {SECTION_LABEL[section]}</span>
            </h1>
            <p className="mt-1 text-sm text-text-2">
              <strong className="font-semibold text-foreground">{current ? countdown(event.startsAt) : "já aconteceu"}</strong>
              {" · "}
              {date.long}
              {event.locationName ? ` · ${event.locationName}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <StatusBadge tone={publication.tone}>{publication.label}</StatusBadge>
              {event.formModel ? (
                <StatusBadge tone={open ? "success" : "neutral"}>{open ? "Inscrições abertas" : "Inscrições fechadas"}</StatusBadge>
              ) : (
                <StatusBadge>Sem inscrição</StatusBadge>
              )}
            </div>
          </div>
        </div>
        {events.length > 1 ? (
          <div className="shrink-0">
            <EventSwitcher groups={groups} current={event.id} />
          </div>
        ) : null}
      </header>
      <LinkTabs
        label="Seções do evento"
        active={section}
        tabs={sectionsFor(event, user.permissions).map((key) => ({ key, label: SECTION_LABEL[key], href: sectionHref(key, event.id) }))}
      />
    </>
  );
}

/** Linha abaixo das abas: o que a seção mostra e o que dá para fazer nela. */
export function SectionBar({ description, actions }: { description: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <p className="max-w-2xl text-sm text-text-2">{description}</p>
      {actions ? <div className="flex flex-wrap items-center gap-2 lg:justify-end">{actions}</div> : null}
    </div>
  );
}
