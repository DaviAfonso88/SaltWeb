import { EmptyState } from "@/components/painel/EmptyState";
import { EventHeader, SectionBar } from "@/components/painel/evento/EventHeader";
import { BudgetPanel } from "@/components/painel/gastos/BudgetPanel";
import { ExpenseForm } from "@/components/painel/gastos/ExpenseForm";
import { ExpenseItem } from "@/components/painel/gastos/ExpenseItem";
import { PageHeader } from "@/components/painel/PageHeader";
import { can, requirePermission } from "@/lib/auth/guard";
import { pickEvent } from "@/lib/events/panel";
import { listExpenses } from "@/lib/expenses/queries";
import { formatCurrency } from "@/lib/format";
import { getEventPaymentSummary } from "@/lib/registrations/queries";
import { cn } from "@/lib/utils";

export const metadata = { title: "Gastos" };

function Figure({ label, value, hint, negative }: { label: string; value: string; hint: string; negative?: boolean }) {
  return (
    <div className="grid content-start gap-1 rounded-2xl border border-border bg-card p-4">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className={cn("m-0 break-words font-display text-2xl font-semibold leading-tight tracking-[-0.02em] tabular-nums", negative && "text-destructive")}>
        {value}
      </dd>
      <dd className="m-0 text-xs text-text-3">{hint}</dd>
    </div>
  );
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const user = await requirePermission("gastos.ver");
  const sp = await searchParams;

  const { events, event } = await pickEvent(user, "gastos", sp.evento);
  if (!event) {
    return (
      <>
        <PageHeader title="Gastos" />
        <EmptyState title="Nenhum evento ainda" description="Crie um evento para controlar os gastos." />
      </>
    );
  }

  const [{ rows, totalCents, budgetCents, byCategory, owed }, payments] = await Promise.all([listExpenses(event.id), getEventPaymentSummary(event.id)]);

  // Dinheiro de inscrições canceladas fica fora: pode ter sido devolvido.
  const balance = payments.receivedCents - totalCents;
  const canManage = can(user, "gastos.gerenciar");

  return (
    <>
      <EventHeader user={user} events={events} event={event} section="gastos" />
      <SectionBar description="Quanto o evento arrecadou nas inscrições e quanto já foi gasto." />

      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Arrecadado" value={formatCurrency(payments.receivedCents)} hint="pagamentos com baixa" />
        <Figure label="A receber" value={formatCurrency(payments.pendingCents)} hint="ainda em aberto" />
        <Figure label="Gasto" value={formatCurrency(totalCents)} hint={`${rows.length} lançamento(s)`} />
        <Figure label="Saldo" value={formatCurrency(balance)} hint="arrecadado menos gasto" negative={balance < 0} />
      </dl>

      <div className="grid max-w-3xl gap-6">
        <BudgetPanel key={event.id} eventId={event.id} budgetCents={budgetCents} spentCents={totalCents} canManage={canManage} />

        {owed.length ? (
          <section aria-labelledby="reembolso-titulo" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 id="reembolso-titulo" className="font-display text-lg font-semibold">
              A reembolsar
            </h2>
            <ul className="mt-2 grid divide-y divide-border">
              {owed.map((p) => (
                <li key={p.name} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 last:pb-0">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-sm tabular-nums text-text-2">
                    <strong className="font-semibold text-foreground">{formatCurrency(p.cents)}</strong> · {p.count} {p.count === 1 ? "compra" : "compras"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {byCategory.length > 1 ? (
          <section aria-labelledby="categorias-titulo" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 id="categorias-titulo" className="font-display text-lg font-semibold">
              Por categoria
            </h2>
            <ul className="mt-3 grid gap-3">
              {byCategory.map((c) => (
                <li key={c.name} className="grid gap-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>{c.name}</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(c.cents)}</span>
                  </div>
                  <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((c.cents / byCategory[0].cents) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {canManage ? <ExpenseForm key={event.id} eventId={event.id} /> : null}

        {rows.length ? (
          <section aria-labelledby="lancamentos-titulo" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 id="lancamentos-titulo" className="font-display text-lg font-semibold">
              Lançamentos
            </h2>
            <ul className="grid divide-y divide-border">
              {rows.map((r) => (
                <ExpenseItem key={r.id} expense={r} canManage={canManage} />
              ))}
            </ul>
          </section>
        ) : (
          <EmptyState title="Nenhum gasto lançado" description="Anote aqui as compras do evento para acompanhar o saldo." />
        )}
      </div>
    </>
  );
}
