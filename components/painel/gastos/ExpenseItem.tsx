"use client";

import { Check, Paperclip, Pencil, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { StatusBadge } from "@/components/painel/StatusBadge";
import { Button } from "@/components/ui/button";
import { deleteExpense, setReimbursed } from "@/lib/expenses/actions";
import { receiptUrl } from "@/lib/expenses/options";
import type { ExpenseRow } from "@/lib/expenses/queries";
import { formatCurrency, formatDate, formatDay } from "@/lib/format";

import { ExpenseForm } from "./ExpenseForm";

export function ExpenseItem({ expense, canManage }: { expense: ExpenseRow; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const close = useCallback(() => setEditing(false), []);
  const owed = expense.needsReimbursement && !expense.reimbursedAt;

  function reimburse(done: boolean) {
    startTransition(async () => {
      const result = await setReimbursed(expense.id, done);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.message) toast.success(result.message);
      router.refresh();
    });
  }

  if (editing) {
    return (
      <li className="py-3">
        <ExpenseForm eventId={expense.eventId} expense={expense} onDone={close} />
      </li>
    );
  }

  return (
    <li className="grid gap-2 py-3 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-semibold">{expense.description}</p>
          <p className="text-xs text-text-3">
            {[
              expense.category,
              expense.spentOn ? formatDay(expense.spentOn) : null,
              expense.paidBy ? `pago por ${expense.paidBy}` : null,
              expense.createdByLabel ? `lançado por ${expense.createdByLabel}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(expense.amountCents)}</span>
      </div>

      {expense.needsReimbursement ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-text-2">
          <StatusBadge tone={owed ? "warning" : "success"}>{owed ? "A reembolsar" : "Reembolsado"}</StatusBadge>
          {expense.reimbursedAt ? `em ${formatDate(expense.reimbursedAt)} por ${expense.reimbursedByLabel ?? "—"}` : null}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        {expense.receiptName ? (
          <Button asChild variant="outline" className="min-h-11 rounded-full">
            <a href={receiptUrl(expense.id)} target="_blank" rel="noopener noreferrer">
              <Paperclip aria-hidden /> Comprovante
              <span className="sr-only"> de {expense.description} (abre em nova aba)</span>
            </a>
          </Button>
        ) : null}
        {canManage ? (
          <>
            {expense.needsReimbursement ? (
              <Button type="button" variant={owed ? "outline" : "ghost"} className="min-h-11 rounded-full" disabled={pending} onClick={() => reimburse(owed)}>
                {owed ? <Check aria-hidden /> : <Undo2 aria-hidden />}
                {owed ? "Marcar reembolsado" : "Desfazer reembolso"}
                <span className="sr-only">: {expense.description}</span>
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => setEditing(true)}>
              <Pencil aria-hidden /> Editar
              <span className="sr-only">: {expense.description}</span>
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="ghost" className="size-11 text-destructive" aria-label={`Excluir gasto: ${expense.description}`}>
                  <Trash2 aria-hidden />
                </Button>
              }
              title="Excluir gasto?"
              description={`“${expense.description}” sairá das contas do evento${expense.receiptName ? ", junto com o comprovante" : ""}.`}
              confirmLabel="Excluir"
              onConfirm={async () => {
                const result = await deleteExpense(expense.id);
                if (result.ok) router.refresh();
                return result;
              }}
            />
          </>
        ) : null}
      </div>
    </li>
  );
}
