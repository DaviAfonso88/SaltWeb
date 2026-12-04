"use client";

import { Loader2, PackagePlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/painel/FieldError";
import { TextField } from "@/components/painel/TextField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { restockFestaItem } from "@/lib/events/actions";

type Props = {
  eventId: string;
  item: string;
  /** Total configurado no evento. */
  quantidade: number;
  /** Unidades já escolhidas por inscrições não canceladas. */
  usado: number;
};

type Operation = "acrescentar" | "retirar";

const OPERATIONS: { value: Operation; label: string }[] = [
  { value: "acrescentar", label: "Acrescentar" },
  { value: "retirar", label: "Retirar" },
];

export function RestockButton({ eventId, item, quantidade, usado }: Props) {
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState<Operation>("acrescentar");
  const [units, setUnits] = useState("");
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  const removing = operation === "retirar";
  /** Só dá para retirar o que ninguém escolheu. */
  const free = Math.max(0, quantidade - usado);
  const typed = Number(units);
  const amount = Number.isInteger(typed) && typed > 0 ? typed : 0;
  const tooMany = removing && amount > free;
  const total = tooMany ? quantidade : quantidade + (removing ? -amount : amount);

  function clearErrors() {
    setError(undefined);
    setFieldErrors(undefined);
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    setOperation("acrescentar");
    setUnits("");
    clearErrors();
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearErrors();
    startTransition(async () => {
      const result = await restockFestaItem({ eventId, item, operacao: operation, unidades: typed });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors?.unidades);
        if (!result.fieldErrors?.unidades) setError(result.error);
        return;
      }
      toast.success(result.message ?? "Estoque atualizado.");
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
          <DialogTitle className="break-words leading-snug">Estoque de {item}</DialogTitle>
          <DialogDescription>
            Hoje o total é {quantidade}, com {usado} já {usado === 1 ? "escolhido" : "escolhidos"}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <RadioGroup
            aria-label="O que fazer"
            value={operation}
            onValueChange={(value) => {
              setOperation(value as Operation);
              clearErrors();
            }}
            className="grid-cols-2"
          >
            {OPERATIONS.map((o) => (
              <Label
                key={o.value}
                htmlFor={`operacao-${o.value}`}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-purple-tint"
              >
                <RadioGroupItem id={`operacao-${o.value}`} value={o.value} />
                {o.label}
              </Label>
            ))}
          </RadioGroup>
          <TextField
            name="unidades"
            label={removing ? "Unidades a retirar" : "Unidades a acrescentar"}
            type="number"
            inputMode="numeric"
            min={1}
            max={removing ? free : undefined}
            step={1}
            value={units}
            onChange={(e) => {
              setUnits(e.target.value);
              clearErrors();
            }}
            hint={removing ? (free ? `Dá para retirar até ${free}.` : "Todas as unidades já foram escolhidas.") : undefined}
            errors={fieldErrors}
          />
          <p aria-live="polite" className="text-sm text-text-2">
            {tooMany ? (
              <span className="text-destructive">Não dá para retirar mais do que está disponível ({free}).</span>
            ) : (
              <>
                Novo total: <strong className="text-foreground">{total}</strong> ·{" "}
                {total >= usado ? `ficam ${total - usado} disponíveis` : `ainda faltam ${usado - total} para cobrir o que já foi escolhido`}
              </>
            )}
          </p>
          <FormError message={error} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" className="min-h-11 rounded-full px-6" disabled={pending || !units || tooMany}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {pending ? "Salvando…" : removing ? "Retirar" : "Acrescentar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
