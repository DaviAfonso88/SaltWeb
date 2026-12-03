import { Download, Plus } from "lucide-react";
import Link from "next/link";

import { DataTable, type Column } from "@/components/painel/DataTable";
import { EmptyState } from "@/components/painel/EmptyState";
import { EventHeader, SectionBar } from "@/components/painel/evento/EventHeader";
import { BulkBar, BulkSelection, SelectAll, SelectRow, SettledNotice } from "@/components/painel/inscricoes/BulkActions";
import { DeleteAllRegistrations } from "@/components/painel/inscricoes/DeleteAllRegistrations";
import { OverdueList } from "@/components/painel/inscricoes/OverdueList";
import { PaymentSummary } from "@/components/painel/inscricoes/PaymentSummary";
import { PageHeader } from "@/components/painel/PageHeader";
import { Pagination, parsePage } from "@/components/painel/Pagination";
import { REGISTRATION_STATUS, StatusBadge } from "@/components/painel/StatusBadge";
import { WhatsappButton } from "@/components/painel/WhatsappButton";
import { Button } from "@/components/ui/button";
import { can, requirePermission } from "@/lib/auth/guard";
import { pickEvent } from "@/lib/events/panel";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { listOverdue } from "@/lib/registrations/overdue";
import { hasFicha } from "@/lib/forms/ficha-config";
import { isSettled, paymentStatusLabel } from "@/lib/registrations/payment";
import { getEventPaymentSummary, listRegistrations, REGISTRATION_STATUSES } from "@/lib/registrations/queries";
import { registrationWhatsappUrl } from "@/lib/registrations/whatsapp";
import { cn } from "@/lib/utils";

export const metadata = { title: "Inscrições" };

type SearchParams = { evento?: string; situacao?: string; ver?: string; q?: string; page?: string };

export default async function RegistrationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("inscricoes.ver");
  const sp = await searchParams;

  const { events, event } = await pickEvent(user, "inscricoes", sp.evento);
  if (!event) {
    return (
      <>
        <PageHeader title="Inscrições" />
        <EmptyState
          title="Nenhum evento com inscrição"
          description="Crie um evento com formulário de inscrição para receber respostas."
          action={
            can(user, "eventos.gerenciar") ? (
              <Button asChild className="min-h-11 rounded-full">
                <Link href="/painel/eventos/novo">Novo evento</Link>
              </Button>
            ) : undefined
          }
        />
      </>
    );
  }

  const status = REGISTRATION_STATUSES.find((s) => s === sp.situacao);
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const page = parsePage(sp.page);

  const [{ rows, total, counts }, payments, overdue] = await Promise.all([
    listRegistrations({ eventId: event.id, status, q, page }),
    getEventPaymentSummary(event.id),
    listOverdue(event.id),
  ]);
  const showOverdue = sp.ver === "atrasados";
  const overdueIds = new Set(overdue.map((o) => o.id));
  const allCount = counts.pending + counts.confirmed + counts.cancelled;
  const canManage = can(user, "inscricoes.gerenciar");
  const canExport = can(user, "inscricoes.exportar");
  const festa = event.formModel === "festa";

  const withParams = (extra: { situacao?: string }) => {
    const p = new URLSearchParams({ evento: event.id });
    if (q) p.set("q", q);
    if (extra.situacao) p.set("situacao", extra.situacao);
    return `/painel/inscricoes?${p.toString()}`;
  };
  const exportHref = (formato: "csv" | "pdf") => {
    const p = new URLSearchParams({ evento: event.id, formato });
    if (status) p.set("situacao", status);
    if (q) p.set("q", q);
    return `/api/painel/inscricoes/export?${p.toString()}`;
  };

  type Row = (typeof rows)[number];

  const columns: Column<Row>[] = [
    ...(canManage ? [{ key: "select", header: "Marcar", head: <SelectAll />, className: "w-11", cell: (r: Row) => <SelectRow id={r.id} name={r.name} /> }] : []),
    { key: "n", header: "Nº", cell: (r) => <span className="font-semibold tabular-nums">{r.number}</span> },
    {
      key: "name",
      header: "Nome",
      cell: (r) => (
        <Link href={`/painel/inscricoes/${r.id}`} className="font-semibold text-foreground underline-offset-2 hover:underline">
          {r.name}
        </Link>
      ),
    },
    {
      key: "status",
      header: "Situação",
      cell: (r) => <StatusBadge tone={REGISTRATION_STATUS[r.status].tone}>{REGISTRATION_STATUS[r.status].label}</StatusBadge>,
    },
    {
      key: "payment",
      header: "Pagamento",
      cell: (r) =>
        r.amountCents ? (
          <span className="grid">
            <span className="tabular-nums">{formatCurrency(r.amountCents)}</span>
            <span className="text-xs text-text-3">
              {paymentStatusLabel(r.payment)}
              {overdueIds.has(r.id) ? <span className="font-semibold text-destructive"> · atrasado</span> : null}
            </span>
          </span>
        ) : (
          "—"
        ),
    },
    { key: "date", header: "Inscrito em", hideOnMobile: true, cell: (r) => formatDateTime(r.createdAt) },
    { key: "phone", header: "Telefone", cell: (r) => r.phone },
    {
      key: "whatsapp",
      header: "WhatsApp",
      cell: (r) => <WhatsappButton href={registrationWhatsappUrl({ phone: r.phone, name: r.name, number: r.number, eventTitle: event.title })} name={r.name} />,
    },
  ];

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium",
      active ? "border-primary bg-purple-tint text-purple-dark" : "border-border bg-card text-text-2 hover:bg-muted",
    );

  return (
    <>
      <EventHeader user={user} events={events} event={event} section="inscricoes" />
      <SectionBar
        description={canManage ? "Marque uma ou mais inscrições para confirmar ou cancelar de uma vez." : "Quem se inscreveu neste evento."}
        actions={
          <>
            {festa && canManage ? (
              <Button asChild className="min-h-11 rounded-full">
                <Link href={`/painel/inscricoes/novo?evento=${event.id}`}>
                  <Plus aria-hidden /> Nova inscrição
                </Link>
              </Button>
            ) : null}
            {canExport && total > 0 ? (
              <>
                <Button asChild variant="outline" className="min-h-11 rounded-full">
                  <a href={exportHref("csv")} download>
                    <Download aria-hidden /> CSV
                  </a>
                </Button>
                <Button asChild variant="outline" className="min-h-11 rounded-full">
                  <a href={exportHref("pdf")} download>
                    <Download aria-hidden /> PDF
                  </a>
                </Button>
              </>
            ) : null}
            {allCount && canManage ? (
              <DeleteAllRegistrations eventId={event.id} eventTitle={event.title} total={allCount} keepsParticipants={hasFicha(event.formModel)} />
            ) : null}
          </>
        }
      />

      {payments.registrations || payments.cancelledPaidCents ? <PaymentSummary summary={payments} /> : null}

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
          <Link href={withParams({})} aria-current={!status && !showOverdue ? "page" : undefined} className={chip(!status && !showOverdue)}>
            Todas <span className="tabular-nums text-text-3">{allCount}</span>
          </Link>
          {REGISTRATION_STATUSES.map((s) => (
            <Link key={s} href={withParams({ situacao: s })} aria-current={status === s && !showOverdue ? "page" : undefined} className={chip(status === s && !showOverdue)}>
              {REGISTRATION_STATUS[s].label} <span className="tabular-nums text-text-3">{counts[s]}</span>
            </Link>
          ))}
          {overdue.length || showOverdue ? (
            <Link href={`/painel/inscricoes?evento=${event.id}&ver=atrasados`} aria-current={showOverdue ? "page" : undefined} className={chip(showOverdue)}>
              Atrasados <span className="font-semibold tabular-nums text-destructive">{overdue.length}</span>
            </Link>
          ) : null}
        </nav>
        <form method="get" role="search" className={cn("flex flex-wrap items-end gap-2", showOverdue && "hidden")}>
          <input type="hidden" name="evento" value={event.id} />
          {status ? <input type="hidden" name="situacao" value={status} /> : null}
          <div className="grid gap-1.5">
            <label htmlFor="q" className="text-sm font-semibold">
              Buscar por nome ou telefone
            </label>
            <input id="q" name="q" type="search" key={q} defaultValue={q} className="min-h-11 w-64 max-w-full rounded-xl border border-input bg-card px-3 text-sm" />
          </div>
          <Button type="submit" className="min-h-11 rounded-full px-5">
            Buscar
          </Button>
        </form>
      </div>

      {showOverdue ? (
        <OverdueList rows={overdue} />
      ) : rows.length ? (
        <BulkSelection key={`${event.id}|${status ?? ""}|${q ?? ""}|${page}`} ids={rows.map((r) => r.id)}>
          {canManage ? <SettledNotice ids={rows.filter((r) => r.status === "pending" && isSettled(r.payment)).map((r) => r.id)} /> : null}
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption={`Inscrições de ${event.title}`} />
          <Pagination page={page} total={total} basePath="/painel/inscricoes" params={{ evento: event.id, situacao: status, q }} />
          {canManage ? <BulkBar eventId={event.id} stock={festa} /> : null}
        </BulkSelection>
      ) : (
        <EmptyState
          title={allCount ? "Nenhuma inscrição com esses filtros" : "Nenhuma inscrição ainda"}
          description={allCount ? "Tente limpar a busca ou trocar a situação." : "Quando alguém se inscrever, aparece aqui."}
        />
      )}
    </>
  );
}
