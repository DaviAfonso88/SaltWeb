"use client";

import { Loader2 } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { FieldError, FormError } from "@/components/painel/FieldError";
import { Field, SelectField } from "@/components/painel/participantes/Field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveExpense } from "@/lib/expenses/actions";
import { EXPENSE_CATEGORIES, MAX_RECEIPT_BYTES, RECEIPT_ACCEPT } from "@/lib/expenses/options";
import type { ExpenseRow } from "@/lib/expenses/queries";

/** Lança um gasto ou, com `expense`, edita um. */
export function ExpenseForm({ eventId, expense, onDone }: { eventId: string; expense?: ExpenseRow; onDone?: () => void }) {
  const [state, action, pending] = useActionState(saveExpense, undefined);
  const [tooBig, setTooBig] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const prefix = useId();
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  // Só limpa o formulário quando salvou: com erro, o que foi digitado continua lá.
  useEffect(() => {
    if (!state?.ok) return;
    toast.success(state.message ?? "Gasto salvo.");
    if (onDone) onDone();
    else form.current?.reset();
  }, [state, onDone]);

  return (
    <form
      ref={form}
      noValidate
      aria-labelledby={`${prefix}-titulo`}
      onSubmit={(e) => {
        e.preventDefault();
        if (tooBig) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 sm:p-6"
    >
      <h2 id={`${prefix}-titulo`} className="font-display text-lg font-semibold sm:col-span-2">
        {expense ? "Editar gasto" : "Lançar gasto"}
      </h2>
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="id" value={expense?.id ?? ""} />
      <Field id={`${prefix}-description`} name="description" label="O que foi comprado" maxLength={120} defaultValue={expense?.description} error={errors?.description} className="sm:col-span-2" />
      <Field
        id={`${prefix}-amount`}
        name="amount"
        label="Valor (R$)"
        type="number"
        inputMode="decimal"
        min={0}
        step="0.01"
        defaultValue={expense ? (expense.amountCents / 100).toFixed(2) : undefined}
        error={errors?.amount}
      />
      <SelectField id={`${prefix}-category`} name="category" label="Categoria" defaultValue={expense?.category ?? ""} error={errors?.category}>
        <option value="">Sem categoria</option>
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </SelectField>
      <Field id={`${prefix}-paidBy`} name="paidBy" label="Quem pagou" maxLength={80} defaultValue={expense?.paidBy ?? ""} error={errors?.paidBy} />
      <Field id={`${prefix}-spentOn`} name="spentOn" label="Data da compra" type="date" defaultValue={expense?.spentOn ?? ""} error={errors?.spentOn} />
      <div className="flex min-h-11 items-center gap-3 sm:col-span-2">
        <Checkbox id={`${prefix}-reembolso`} name="needsReimbursement" className="size-5 rounded-[6px]" defaultChecked={expense?.needsReimbursement} />
        <Label htmlFor={`${prefix}-reembolso`} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-normal">
          Quem pagou usou dinheiro próprio e precisa ser reembolsado
        </Label>
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`${prefix}-receipt`} className="text-sm font-semibold">
          Comprovante (foto ou PDF, até 4 MB)
        </Label>
        <Input
          id={`${prefix}-receipt`}
          name="receipt"
          type="file"
          accept={RECEIPT_ACCEPT}
          aria-describedby={`${prefix}-receipt-erro`}
          className="min-h-11 rounded-xl bg-card py-2.5"
          onChange={(e) => setTooBig((e.target.files?.[0]?.size ?? 0) > MAX_RECEIPT_BYTES)}
        />
        <FieldError id={`${prefix}-receipt-erro`} errors={tooBig ? ["O comprovante deve ter no máximo 4 MB."] : errors?.receipt} />
        {expense?.receiptName ? (
          <div className="flex min-h-11 items-center gap-3">
            <Checkbox id={`${prefix}-remover`} name="removeReceipt" className="size-5 rounded-[6px]" />
            <Label htmlFor={`${prefix}-remover`} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-normal">
              Remover o comprovante atual ({expense.receiptName})
            </Label>
          </div>
        ) : null}
      </div>
      <div className="grid gap-3 sm:col-span-2">
        <FormError message={state && !state.ok ? state.error : undefined} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || tooBig} className="min-h-11 w-fit rounded-full px-6">
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {pending ? "Salvando…" : expense ? "Salvar" : "Lançar gasto"}
          </Button>
          {onDone ? (
            <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={pending} onClick={onDone}>
              Cancelar
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
