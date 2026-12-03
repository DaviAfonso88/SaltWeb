"use client";

import { Banknote, Check, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { Field, SelectField } from "@/components/painel/participantes/Field";
import { StatusBadge, type StatusTone } from "@/components/painel/StatusBadge";
import { WhatsappButton } from "@/components/painel/WhatsappButton";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate, formatDay } from "@/lib/format";
import { registerPayment, setInstallmentDue, setInstallmentPaid } from "@/lib/registrations/actions";
import { methodLabel, PAYMENT_METHODS, receivedCents, type Installment } from "@/lib/registrations/payment";

export type PaymentRow = Installment & {
  /** Vencimento que vale hoje (definido à mão ou pelo calendário do evento). */
  due: string | null;
  overdue: boolean;
};

function situation(row: PaymentRow): { label: string; tone: StatusTone } {
  if (row.pago) return { label: "Paga", tone: "success" };
  if (row.overdue) return { label: "Atrasada", tone: "danger" };
  return receivedCents(row) ? { label: "Parcial", tone: "warning" } : { label: "Em aberto", tone: "neutral" };
}

function RegisterPaymentForm({ id, openCents, suggestedCents, today, onDone }: { id: string; openCents: number; suggestedCents: number; today: string; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amount, setAmount] = useState((suggestedCents / 100).toFixed(2));
  const [method, setMethod] = useState("pix");
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await registerPayment(id, { amount, method, date });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Pagamento registrado.");
      router.refresh();
      onDone();
    });
  }

  return (
    <form onSubmit={submit} aria-label="Registrar pagamento" className="grid gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:grid-cols-3">
      <Field
        id="pagamento-valor"
        label="Valor recebido (R$)"
        type="number"
        inputMode="decimal"
        min="0.01"
        step="0.01"
        max={(openCents / 100).toFixed(2)}
        required
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        error={errors.amount}
        hint={`Falta ${formatCurrency(openCents)}.`}
      />
      <SelectField id="pagamento-forma" label="Forma" value={method} onChange={(e) => setMethod(e.target.value)} error={errors.method}>
        {PAYMENT_METHODS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </SelectField>
      <Field id="pagamento-data" label="Recebido em" type="date" max={today} required value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" className="min-h-11 rounded-full px-5" disabled={pending}>
          {pending ? "Salvando…" : "Salvar pagamento"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={pending} onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function DueEditor({ id, index, row, onDone }: { id: string; index: number; row: PaymentRow; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(row.due ?? "");

  function save(next: string) {
    startTransition(async () => {
      const result = await setInstallmentDue(id, index, next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.message) toast.success(result.message);
      router.refresh();
      onDone();
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(date);
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <Field id={`vencimento-${index}`} label={`Vencimento de ${row.rotulo}`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      <Button type="submit" className="min-h-11 rounded-full" disabled={pending}>
        Salvar
      </Button>
      {row.vence ? (
        <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={() => save("")}>
          Usar o do evento
        </Button>
      ) : null}
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={pending} onClick={onDone}>
        Cancelar
      </Button>
    </form>
  );
}

function InstallmentItem({ id, index, row, canManage }: { id: string; index: number; row: PaymentRow; canManage: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingDue, setEditingDue] = useState(false);
  const received = receivedCents(row);
  const { label, tone } = situation(row);

  function settle() {
    startTransition(async () => {
      const result = await setInstallmentPaid(id, index, true);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Baixa registrada.");
      router.refresh();
    });
  }

  return (
    <li className="grid gap-3 rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="text-sm font-semibold first-letter:uppercase">{row.rotulo}</p>
          <p className="text-sm tabular-nums text-text-2">
            {formatCurrency(row.valorCentavos)}
            {!row.pago && received ? ` · falta ${formatCurrency(row.valorCentavos - received)}` : ""}
            {!row.pago && row.due ? ` · vence ${formatDay(row.due)}` : ""}
          </p>
        </div>
        <StatusBadge tone={tone}>{label}</StatusBadge>
      </div>

      {row.recebimentos?.length ? (
        <ul aria-label={`Recebimentos de ${row.rotulo}`} className="grid gap-1 border-l-2 border-success pl-3 text-xs text-text-2">
          {row.recebimentos.map((r, i) => (
            <li key={i} className="tabular-nums">
              {[formatCurrency(r.valorCentavos), methodLabel(r.forma), formatDay(r.em), `baixa por ${r.por}`].filter(Boolean).join(" · ")}
            </li>
          ))}
        </ul>
      ) : row.pago && row.pagoEm ? (
        <p className="border-l-2 border-success pl-3 text-xs text-text-2">Paga em {formatDate(row.pagoEm)}</p>
      ) : null}

      {canManage ? (
        editingDue ? (
          <DueEditor id={id} index={index} row={row} onDone={() => setEditingDue(false)} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {!row.pago ? (
              <>
                <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={settle}>
                  <Check aria-hidden /> Dar baixa
                  <span className="sr-only">: {row.rotulo}</span>
                </Button>
                <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => setEditingDue(true)}>
                  {row.due ? "Mudar vencimento" : "Definir vencimento"}
                  <span className="sr-only">: {row.rotulo}</span>
                </Button>
              </>
            ) : null}
            {received ? (
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="ghost" className="min-h-11 rounded-full text-destructive">
                    <RotateCcw aria-hidden /> Estornar
                    <span className="sr-only">: {row.rotulo}</span>
                  </Button>
                }
                title="Estornar o pagamento?"
                description={`${formatCurrency(received)} de “${row.rotulo}” voltam a ficar em aberto. O histórico da inscrição guarda a mudança.`}
                confirmLabel="Estornar"
                onConfirm={async () => {
                  const result = await setInstallmentPaid(id, index, false);
                  if (result.ok) router.refresh();
                  return result;
                }}
              />
            ) : null}
          </div>
        )
      ) : null}
    </li>
  );
}

export function PaymentPanel({
  id,
  name,
  rows,
  plan,
  today,
  chargeUrl,
  canManage,
}: {
  id: string;
  name: string;
  rows: PaymentRow[];
  /** Plano de pagamento (define o título da seção). */
  plan?: string;
  today: string;
  /** Cobrança pronta no WhatsApp; só quando há valor atrasado. */
  chargeUrl: string | null;
  canManage: boolean;
}) {
  const [registering, setRegistering] = useState(false);
  const totalCents = rows.reduce((sum, p) => sum + p.valorCentavos, 0);
  const paidCents = rows.reduce((sum, p) => sum + receivedCents(p), 0);
  const openCents = totalCents - paidCents;
  const next = rows.find((p) => !p.pago);
  const overdueCents = rows.reduce((sum, p) => sum + (p.overdue ? p.valorCentavos - receivedCents(p) : 0), 0);

  return (
    <section aria-labelledby="parcelas-titulo" className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="parcelas-titulo" className="font-display text-lg font-semibold">
          {plan === "credito" ? "Cartão de crédito" : plan === "carne" ? "Carnê" : "Pagamento"}
        </h2>
        <p className="text-sm tabular-nums text-text-2">
          Recebido {formatCurrency(paidCents)} de {formatCurrency(totalCents)}
        </p>
      </div>

      {overdueCents ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning-tint px-4 py-3">
          <p className="text-sm">
            <strong className="font-semibold">{formatCurrency(overdueCents)} em atraso.</strong>
          </p>
          {chargeUrl ? <WhatsappButton href={chargeUrl} name={name} label="Cobrar" /> : null}
        </div>
      ) : null}

      {canManage && openCents > 0 ? (
        registering ? (
          <RegisterPaymentForm
            id={id}
            openCents={openCents}
            suggestedCents={next ? next.valorCentavos - receivedCents(next) : openCents}
            today={today}
            onDone={() => setRegistering(false)}
          />
        ) : (
          <Button type="button" className="min-h-11 w-fit rounded-full" onClick={() => setRegistering(true)}>
            <Banknote aria-hidden /> Registrar pagamento
          </Button>
        )
      ) : null}

      <ul className="grid gap-2">
        {rows.map((row, i) => (
          <InstallmentItem key={`${i}-${row.rotulo}`} id={id} index={i} row={row} canManage={canManage} />
        ))}
      </ul>
    </section>
  );
}
