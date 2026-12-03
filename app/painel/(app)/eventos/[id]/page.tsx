import { ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ActivityList, Panel } from "@/components/painel/dashboard/blocks";
import { EventMetrics } from "@/components/painel/dashboard/EventOverview";
import { EventHeader } from "@/components/painel/evento/EventHeader";
import { RegistrationToggle } from "@/components/painel/evento/RegistrationToggle";
import { PublicationButtons } from "@/components/painel/eventos/PublicationButtons";
import { Button } from "@/components/ui/button";
import { can, canAny, requireAnyPermission } from "@/lib/auth/guard";
import { CHECKIN_VIEW } from "@/lib/checkin/permissions";
import { timeAgo } from "@/lib/dashboard/time";
import { listEventsFor } from "@/lib/events/panel";
import { EVENT_PERMISSIONS, sectionHref, sectionsFor } from "@/lib/events/selection";
import { getEventSummary } from "@/lib/events/summary";
import { formatCurrency, formatDateTime } from "@/lib/format";

export const metadata = { title: "Resumo do evento" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function EventSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyPermission(EVENT_PERMISSIONS);
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const events = await listEventsFor(user);
  const event = events.find((e) => e.id === id);
  if (!event) notFound();

  const sections = sectionsFor(event, user.permissions);
  const manage = can(user, "eventos.gerenciar");
  const summary = await getEventSummary(id, {
    drafts: true,
    registrations: can(user, "inscricoes.ver"),
    stock: canAny(user, ["estoque.ver", "inscricoes.ver"]),
    money: canAny(user, ["inscricoes.ver", "gastos.ver"]),
    expenses: can(user, "gastos.ver"),
    participants: can(user, "participantes.ver"),
    attendance: canAny(user, CHECKIN_VIEW),
  });
  if (!summary) notFound();
  const { overview, todo, pendingGuardians, presence, recent } = summary;

  const list = sectionHref("inscricoes", id);
  const left = overview.stock?.missing.reduce((sum, i) => sum + i.restante, 0) ?? 0;
  const tasks = [
    todo?.settledPending
      ? {
          title: `${plural(todo.settledPending, "inscrição paga", "inscrições pagas")} sem confirmar`,
          detail: "Pagamento completo, só falta confirmar.",
          href: `${list}&situacao=pending`,
        }
      : null,
    todo && todo.pending > todo.settledPending
      ? {
          title: `${plural(todo.pending - todo.settledPending, "inscrição pendente", "inscrições pendentes")}`,
          detail: "Esperando a equipe confirmar.",
          href: `${list}&situacao=pending`,
        }
      : null,
    todo?.overdue
      ? {
          title: `${formatCurrency(todo.overdueCents)} em atraso`,
          detail: plural(todo.overdue, "inscrição com pagamento vencido", "inscrições com pagamento vencido"),
          href: `${list}&ver=atrasados`,
        }
      : null,
    todo?.unpaid
      ? {
          title: `${formatCurrency(todo.unpaidCents)} a receber`,
          detail: plural(todo.unpaid, "inscrição com pagamento em aberto", "inscrições com pagamento em aberto"),
          href: list,
        }
      : null,
    pendingGuardians
      ? {
          title: `${plural(pendingGuardians, "menor", "menores")} sem responsável`,
          detail: "Cadastre ao menos um responsável antes do evento.",
          href: `${sectionHref("participantes", id)}&pendente=1`,
        }
      : null,
    overview.stock?.missing.length
      ? {
          title: plural(left, "item sem ninguém para levar", "itens sem ninguém para levar"),
          detail: overview.stock.missing
            .slice(0, 3)
            .map((i) => `${i.nome} (${i.restante})`)
            .join(", ")
            .concat(overview.stock.missing.length > 3 ? " e outros" : ""),
          href: sectionHref("estoque", id),
        }
      : null,
    todo?.cancelledPaidCents
      ? {
          title: `${formatCurrency(todo.cancelledPaidCents)} pagos em inscrições canceladas`,
          detail: "Confira se houve reembolso.",
          href: `${list}&situacao=cancelled`,
        }
      : null,
  ].filter((t) => t !== null);

  // Só fala em pendência quem enxerga alguma área que gera pendência.
  const seesTasks = sections.some((s) => s === "inscricoes" || s === "estoque" || s === "participantes");
  const closesAt = event.registrationClosesAt;
  const expired = closesAt !== null && closesAt <= new Date();
  const toggleHint =
    expired && event.registrationOpen
      ? `Encerradas automaticamente em ${formatDateTime(closesAt)}. Mude a data em Configurar para reabrir.`
      : event.publication !== "published"
        ? "Só vale quando o evento estiver publicado."
        : closesAt && !expired
          ? `Encerra sozinho em ${formatDateTime(closesAt)}.`
          : undefined;
  const hasMetrics = (overview.attendance && event.formModel) || overview.stock || overview.money;

  return (
    <>
      <EventHeader user={user} events={events} event={event} section="resumo" />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          {seesTasks ? (
            <Panel id="pendencias-titulo" title="Para resolver">
              {tasks.length ? (
                <ul className="grid divide-y divide-border">
                  {tasks.map((t) => (
                    <li key={t.title}>
                      <Link href={t.href} className="group -mx-2 flex min-h-14 items-center justify-between gap-3 rounded-xl px-2 py-2 hover:bg-muted">
                        <span className="min-w-0">
                          <span className="block font-semibold">{t.title}</span>
                          <span className="block text-sm text-text-2">{t.detail}</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-text-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl bg-success-tint p-3 text-sm text-success">Nada pendente neste evento.</p>
              )}
            </Panel>
          ) : null}

          {presence?.expected ? (
            <Panel id="presenca-titulo" title="Presença" link={{ href: sectionHref("presenca", id), label: "Abrir a lista" }}>
              <p className="mt-2 text-sm text-text-2">
                <strong className="font-display text-2xl font-semibold tabular-nums text-foreground">
                  {presence.arrived} de {presence.expected}
                </strong>{" "}
                chegaram
              </p>
            </Panel>
          ) : null}

          {hasMetrics ? (
            <Panel id="numeros-titulo" title="Números">
              <EventMetrics event={overview} className="mt-2" />
            </Panel>
          ) : null}

          {!seesTasks && !hasMetrics && !presence?.expected ? <p className="text-sm text-text-2">Ainda não há números para mostrar neste evento.</p> : null}
        </div>

        <div className="grid min-w-0 gap-6">
          {manage ? (
            <Panel id="situacao-titulo" title="No site">
              <div className="grid gap-4">
                {event.formModel ? <RegistrationToggle eventId={id} open={event.registrationOpen} hint={toggleHint} /> : null}
                <div className="flex flex-wrap gap-2">
                  <PublicationButtons event={event} />
                  {event.publication === "published" ? (
                    <Button asChild variant="outline" className="min-h-11 rounded-full">
                      <a href={`/eventos/${event.slug}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink aria-hidden /> Ver no site<span className="sr-only"> (abre em nova aba)</span>
                      </a>
                    </Button>
                  ) : null}
                </div>
              </div>
            </Panel>
          ) : null}

          {recent && event.formModel ? (
            <Panel id="ultimas-titulo" title="Últimas inscrições" link={{ href: list, label: "Ver todas" }}>
              <ActivityList
                empty="Nenhuma inscrição ainda."
                items={recent.map((r) => ({ key: r.id, title: r.name, detail: `Nº ${r.number}`, meta: timeAgo(r.createdAt), href: `/painel/inscricoes/${r.id}` }))}
              />
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
