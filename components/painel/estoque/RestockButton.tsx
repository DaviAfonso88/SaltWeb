"use client";

import { Loader2, PackagePlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/painel/FieldError";
import { TextField } from "@/components/painel/TextField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { restockFestaItem } from "@/lib/events/actions";

type Props = {
  eventId: string;
  item: string;
  /** Total configurado no evento. */
  quantidade: number;
  /** Unidades já escolhidas por inscrições não canceladas. */
  usado: number;
};

export function RestockButton({ eventId, item, quantidade, usado }: Props) {
  const [open, setOpen] = useState(false);
  const [units, setUnits] = useState("");
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  const added = Number(units);
  const total = quantidade + (Number.isInteger(added) && added > 0 ? added : 0);

  function onOpenChange(next: boolean) {
    setOpen(next);
    setUnits("");
    setError(undefined);
    setFieldErrors(undefined);
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(undefined);
    setFieldErrors(undefined);
    startTransition(async () => {
      const result = await restockFestaItem({ eventId, item, unidades: added });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors?.unidades);
        if (!result.fieldErrors?.unidades) setError(result.error);
        return;
      }
      toast.success(result.message ?? "Estoque reabastecido.");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 rounded-full" aria-label={`Reabastecer ${item}`}>
          <PackagePlus aria-hidden /> Reabastecer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words leading-snug">Reabastecer {item}</DialogTitle>
          <DialogDescription>
            Hoje o total é {quantidade}, com {usado} já {usado === 1 ? "escolhido" : "escolhidos"}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <TextField
            name="unidades"
            label="Unidades a acrescentar"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            errors={fieldErrors}
          />
          <p aria-live="polite" className="text-sm text-text-2">
            Novo total: <strong className="text-foreground">{total}</strong> ·{" "}
            {total >= usado ? `ficam ${total - usado} disponíveis` : `ainda faltam ${usado - total} para cobrir o que já foi escolhido`}
          </p>
          <FormError message={error} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" className="min-h-11 rounded-full px-6" disabled={pending || !units}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {pending ? "Salvando…" : "Reabastecer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
