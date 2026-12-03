"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, SelectField } from "@/components/painel/participantes/Field";
import { Button } from "@/components/ui/button";
import { saveFollowup } from "@/lib/followup/actions";
import { NEXT_STEPS, type FollowupKind } from "@/lib/followup/options";

type Props = {
  kind: FollowupKind;
  id: string;
  userId: string;
  assignees: { id: string; name: string }[];
  initial: { assigneeId: string; nextStep: string; followUpOn: string };
};

export function FollowupForm({ kind, id, userId, assignees, initial }: Props) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();
  const changed = value.assigneeId !== initial.assigneeId || value.nextStep !== initial.nextStep || value.followUpOn !== initial.followUpOn;
  const canTake = assignees.some((a) => a.id === userId) && value.assigneeId !== userId;

  function save(next: typeof value) {
    startTransition(async () => {
      const result = await saveFollowup(kind, id, next);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      setValue(next);
      toast.success(result.message ?? "Salvo.");
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      <div className="grid gap-1">
        <SelectField id="acompanhamento-responsavel" label="Responsável" value={value.assigneeId} onChange={(e) => setValue({ ...value, assigneeId: e.target.value })} error={errors.assigneeId}>
          <option value="">Ninguém</option>
          {/* Responsável que perdeu o acesso continua aparecendo até alguém trocar. */}
          {value.assigneeId && !assignees.some((a) => a.id === value.assigneeId) ? <option value={value.assigneeId}>Usuário sem acesso</option> : null}
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.id === userId ? " (você)" : ""}
            </option>
          ))}
        </SelectField>
        {canTake ? (
          <Button type="button" variant="link" className="min-h-11 w-fit px-0" disabled={pending} onClick={() => save({ ...value, assigneeId: userId })}>
            Ficar com essa pessoa
          </Button>
        ) : null}
      </div>
      <Field
        id="acompanhamento-data"
        label="Retomar em"
        type="date"
        value={value.followUpOn}
        onChange={(e) => setValue({ ...value, followUpOn: e.target.value })}
        error={errors.followUpOn}
        hint="No dia, aparece no Dashboard."
        className="content-start"
      />
      {kind === "visitor" ? (
        <SelectField id="acompanhamento-passo" label="Próximo passo" className="sm:col-span-2" value={value.nextStep} onChange={(e) => setValue({ ...value, nextStep: e.target.value })} error={errors.nextStep}>
          <option value="">Ainda não definido</option>
          {NEXT_STEPS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </SelectField>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" className="min-h-11 rounded-full px-5" disabled={pending || !changed}>
          {pending ? "Salvando…" : "Salvar acompanhamento"}
        </Button>
      </div>
    </form>
  );
}
