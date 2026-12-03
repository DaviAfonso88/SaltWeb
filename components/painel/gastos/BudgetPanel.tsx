"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field } from "@/components/painel/participantes/Field";
import { Button } from "@/components/ui/button";
import { saveBudget } from "@/lib/expenses/actions";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Quanto se pretende gastar e quanto disso já foi. */
export function BudgetPanel({ eventId, budgetCents, spentCents, canManage }: { eventId: string; budgetCents: number | null; spentCents: number; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  if (budgetCents === null && !canManage) return null;
  const over = budgetCents !== null && spentCents > budgetCents;
  const percent = budgetCents ? Math.floor((spentCents / budgetCents) * 100) : 0;

  function save(amount: string) {
    startTransition(async () => {
      const result = await saveBudget(eventId, amount);
      if (!result.ok) {
        setError([result.error]);
        return;
      }
      if (result.message) toast.success(result.message);
      setEditing(false);
      router.refresh();
    });
  }

  function open() {
    setValue(budgetCents === null ? "" : (budgetCents / 100).toFixed(2));
    setError(undefined);
    setEditing(true);
  }

  return (
    <section aria-labelledby="orcamento-titulo" className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="orcamento-titulo" className="font-display text-lg font-semibold">
          Orçamento
        </h2>
        {canManage && !editing ? (
          <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={open}>
            <Pencil aria-hidden /> {budgetCents === null ? "Definir orçamento" : "Mudar"}
          </Button>
        ) : null}
      </div>

      {budgetCents !== null ? (
        <>
          <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border">
            <div className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(percent, 100)}%` }} />
          </div>
          <p className="text-sm tabular-nums text-text-2">
            <strong className={cn("font-semibold", over ? "text-destructive" : "text-foreground")}>
              {over ? `${formatCurrency(spentCents - budgetCents)} acima` : `Restam ${formatCurrency(budgetCents - spentCents)}`}
            </strong>
            {" · "}
            {formatCurrency(spentCents)} de {formatCurrency(budgetCents)} ({percent}%)
          </p>
        </>
      ) : editing ? null : (
        <p className="text-sm text-text-2">Sem orçamento definido.</p>
      )}

      {editing ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(value);
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <Field id="orcamento-valor" label="Quanto pretende gastar (R$)" type="number" inputMode="decimal" min={0} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} error={error} />
          <Button type="submit" className="min-h-11 rounded-full" disabled={pending || !value.trim()}>
            Salvar
          </Button>
          {budgetCents !== null ? (
            <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={() => save("")}>
              Remover
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={pending} onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        </form>
      ) : null}
    </section>
  );
}
