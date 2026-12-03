import { notFound } from "next/navigation";
import { z } from "zod";

import { EventHeader } from "@/components/painel/evento/EventHeader";
import { EventForm, type EventFormValues } from "@/components/painel/eventos/EventForm";
import { requirePermission } from "@/lib/auth/guard";
import { listEventsFor } from "@/lib/events/panel";
import { getEventAdmin } from "@/lib/events/queries";
import { toSaoPauloInput } from "@/lib/format";

export const metadata = { title: "Configurar evento" };

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("eventos.gerenciar");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const [data, events] = await Promise.all([getEventAdmin(id), listEventsFor(user)]);
  const panelEvent = events.find((e) => e.id === id);
  if (!data || !panelEvent) notFound();
  const { event, imageUrl, registrationCount } = data;

  const values: EventFormValues = {
    id: event.id,
    version: event.version,
    title: event.title,
    slug: event.slug,
    summary: event.summary ?? "",
    description: event.description ?? "",
    startsAt: toSaoPauloInput(event.startsAt),
    endsAt: toSaoPauloInput(event.endsAt),
    locationName: event.locationName ?? "",
    locationAddress: event.locationAddress ?? "",
    locationMapUrl: event.locationMapUrl ?? "",
    imageUrl,
    imageAlt: event.imageAlt ?? "",
    category: event.category ?? "",
    featured: event.featured,
    externalUrl: event.externalUrl ?? "",
    externalLabel: event.externalLabel ?? "",
    formModel: event.formModel,
    formConfig: event.formConfig,
    registrationOpen: event.registrationOpen,
    registrationClosesAt: toSaoPauloInput(event.registrationClosesAt),
  };

  return (
    <>
      <EventHeader user={user} events={events} event={panelEvent} section="configurar" />
      {/* A chave remonta o formulário com os valores novos depois de cada salvamento. */}
      <EventForm key={`${event.id}-${event.version}`} event={values} modelLocked={registrationCount > 0} />
    </>
  );
}
