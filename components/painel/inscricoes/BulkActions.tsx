"use client";

import { BadgeCheck, CircleDashed, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, use, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setRegistrationsStatus } from "@/lib/registrations/actions";
import type { RegistrationStatus } from "@/lib/registrations/status";

type Selection = {
  ids: string[];
  selected: ReadonlySet<string>;
  set: (ids: string[], checked: boolean) => void;
};

const SelectionContext = createContext<Selection | null>(null);

function useSelection() {
  const value = use(SelectionContext);
  if (!value) throw new Error("Use dentro de BulkSelection.");
  return value;
}

/** Guarda as inscrições marcadas na página. Quem usa passa uma `key` com os filtros: mudou a lista, zera a marcação. */
export function BulkSelection({ ids, children }: { ids: string[]; children: React.ReactNode }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  function set(changed: string[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of changed) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  // Uma inscrição que saiu da página (ex.: excluída em outra aba) deixa de contar.
  const visible = new Set(ids.filter((id) => selected.has(id)));
  return <SelectionContext value={{ ids, selected: visible, set }}>{children}</SelectionContext>;
}

/** Área de toque de 44 px em volta da caixa. */
function Box({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="-m-2 inline-flex size-11 cursor-pointer items-center justify-center">
      <span className="sr-only">{label}</span>
      <Checkbox className="size-5 rounded-[6px]" checked={checked} onCheckedChange={(value) => onChange(value === true)} />
    </label>
  );
}

export function SelectAll() {
  const { ids, selected, set } = useSelection();
  const all = ids.length > 0 && selected.size === ids.length;
  return <Box label="Marcar todas desta página" checked={all} onChange={(checked) => set(ids, checked)} />;
}

export function SelectRow({ id, name }: { id: string; name: string }) {
  const { selected, set } = useSelection();
  return <Box label={`Marcar a inscrição de ${name}`} checked={selected.has(id)} onChange={(checked) => set([id], checked)} />;
}

/** Aviso com as inscrições da página que já pagaram tudo e seguem pendentes. */
export function SettledNotice({ ids }: { ids: string[] }) {
  const { selected, set } = useSelection();
  if (!ids.length || ids.every((id) => selected.has(id))) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-success-tint px-4 py-3">
      <p className="text-sm">
        {ids.length === 1 ? "1 inscrição desta página já pagou tudo e continua pendente." : `${ids.length} inscrições desta página já pagaram tudo e continuam pendentes.`}
      </p>
      <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => set(ids, true)}>
        Marcar {ids.length === 1 ? "esta inscrição" : "estas inscrições"}
      </Button>
    </div>
  );
}

/** Barra fixa no rodapé com o que fazer com as marcadas. */
export function BulkBar({ eventId, stock }: { eventId: string; /** Evento com itens: cancelar devolve ao estoque. */ stock: boolean }) {
  const router = useRouter();
  const { selected, set } = useSelection();
  const [pending, startTransition] = useTransition();
  const total = selected.size;
  const ids = [...selected];

  async function apply(status: RegistrationStatus) {
    const result = await setRegistrationsStatus(eventId, ids, status);
    if (!result.ok) return result;
    if (result.data?.skipped) toast.warning(result.message);
    else toast.success(result.message ?? "Inscrições atualizadas.");
    set(ids, false);
    router.refresh();
    // A mensagem já foi mostrada.
    return undefined;
  }

  function run(status: RegistrationStatus) {
    startTransition(async () => {
      const result = await apply(status);
      if (result && !result.ok) toast.error(result.error);
    });
  }

  return (
    <>
      <p role="status" className="sr-only">
        {total ? `${total} ${total === 1 ? "inscrição marcada" : "inscrições marcadas"}` : ""}
      </p>
      {total ? (
        <div role="group" aria-label="Ações para as inscrições marcadas" className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3 shadow-lg">
          <p aria-hidden className="mr-auto px-1 text-sm font-semibold tabular-nums">
            {total} {total === 1 ? "marcada" : "marcadas"}
          </p>
          <Button type="button" className="min-h-11 rounded-full" disabled={pending} onClick={() => run("confirmed")}>
            <BadgeCheck aria-hidden /> Confirmar
          </Button>
          <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={() => run("pending")}>
            <CircleDashed aria-hidden /> Deixar pendente
          </Button>
          <ConfirmDialog
            trigger={
              <Button type="button" variant="outline" className="min-h-11 rounded-full text-destructive" disabled={pending}>
                Cancelar inscrições
              </Button>
            }
            title={total === 1 ? "Cancelar 1 inscrição?" : `Cancelar ${total} inscrições?`}
            description={
              stock
                ? "Os itens e as vagas voltam para o evento. Para reativar depois, é preciso que ainda caibam."
                : "Elas saem das contagens e da lista de participantes. Os cadastros e as fichas ficam guardados, e dá para reativar depois."
            }
            confirmLabel={total === 1 ? "Cancelar inscrição" : "Cancelar inscrições"}
            onConfirm={() => apply("cancelled")}
          />
          <Button type="button" variant="ghost" className="size-11" aria-label="Desmarcar todas" disabled={pending} onClick={() => set(ids, false)}>
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
    </>
  );
}
