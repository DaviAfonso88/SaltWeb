"use client";

import { Check, RefreshCw, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/painel/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setCheckIn } from "@/lib/checkin/actions";
import { normalizeKey } from "@/lib/text";
import { cn } from "@/lib/utils";

export type AttendanceRow = {
  id: string;
  number: number;
  name: string;
  /** Horário de chegada já formatado; `null` = ainda não chegou. */
  arrived: string | null;
  noGuardian: boolean;
  unpaid: boolean;
};

const VIEWS = [
  { key: "faltam", label: "Faltam" },
  { key: "chegaram", label: "Chegaram" },
  { key: "todos", label: "Todos" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export function AttendanceList({ rows, canMark, linkProfiles }: { rows: AttendanceRow[]; canMark: boolean; linkProfiles: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("todos");
  const [refreshing, startRefresh] = useTransition();
  const [, startTransition] = useTransition();
  const [list, mark] = useOptimistic(rows, (current, change: { id: string; present: boolean }) =>
    current.map((r) => (r.id === change.id ? { ...r, arrived: change.present ? "agora" : null } : r)),
  );

  function toggle(row: AttendanceRow) {
    const present = !row.arrived;
    startTransition(async () => {
      mark({ id: row.id, present });
      const result = await setCheckIn(row.id, present);
      if (!result.ok) toast.error(result.error);
      else if (result.message) toast.success(result.message);
    });
  }

  const arrived = list.filter((r) => r.arrived).length;
  const counts: Record<View, number> = { todos: list.length, chegaram: arrived, faltam: list.length - arrived };
  const term = normalizeKey(query);
  const visible = list.filter(
    (r) => (view === "todos" || (view === "chegaram") === Boolean(r.arrived)) && (!term || normalizeKey(r.name).includes(term) || String(r.number) === term),
  );

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="font-display text-2xl font-semibold tabular-nums">
            {arrived} de {list.length} <span className="text-base font-normal text-text-2">chegaram</span>
          </p>
          <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
            <RefreshCw className={cn(refreshing && "animate-spin")} aria-hidden /> Atualizar
          </Button>
        </div>
        <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border">
          <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${list.length ? (arrived / list.length) * 100 : 0}%` }} />
        </div>
      </div>

      <div className="sticky top-[61px] z-10 -mx-1 grid gap-3 bg-background px-1 py-2 lg:top-0">
        <div className="grid gap-1.5">
          <Label htmlFor="presenca-busca" className="sr-only">
            Buscar por nome ou número
          </Label>
          <Input
            id="presenca-busca"
            type="search"
            autoComplete="off"
            placeholder="Nome ou número"
            className="min-h-12 rounded-xl bg-card text-base"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div role="group" aria-label="Mostrar" className="flex gap-2">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => setView(v.key)}
              className={cn(
                "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border px-3 text-sm font-medium sm:flex-none sm:px-4",
                view === v.key ? "border-primary bg-purple-tint text-purple-dark" : "border-border bg-card text-text-2 hover:bg-muted",
              )}
            >
              {v.label} <span className="tabular-nums text-text-3">{counts[v.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length ? (
        <ul aria-label="Participantes" className="grid gap-2">
          {visible.map((r) => (
            <li key={r.id} className={cn("flex items-center gap-3 rounded-2xl border p-3", r.arrived ? "border-success/40 bg-success-tint" : "border-border bg-card")}>
              <div className="grid min-w-0 flex-1 gap-1">
                <p className="break-words font-semibold leading-snug">
                  {linkProfiles ? (
                    <Link href={`/painel/participantes/${r.id}`} className="underline-offset-2 hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    r.name
                  )}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-2">
                  <span className="tabular-nums">Nº {r.number}</span>
                  {r.arrived ? <span>chegou {r.arrived}</span> : null}
                  {r.noGuardian ? <StatusBadge tone="warning">Sem responsável</StatusBadge> : null}
                  {r.unpaid ? <StatusBadge tone="warning">Pagamento em aberto</StatusBadge> : null}
                </p>
              </div>
              {canMark ? (
                <Button type="button" variant={r.arrived ? "ghost" : "default"} className="min-h-12 shrink-0 rounded-full px-5" onClick={() => toggle(r)}>
                  {r.arrived ? <Undo2 aria-hidden /> : <Check aria-hidden />}
                  {r.arrived ? "Desfazer" : "Chegou"}
                  <span className="sr-only">: {r.name}</span>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-text-2">
          {term ? "Ninguém com esse nome ou número nesta lista." : view === "faltam" ? "Todo mundo já chegou." : "Ninguém marcado ainda."}
        </p>
      )}
    </div>
  );
}
