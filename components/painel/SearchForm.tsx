import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Busca por GET; `hidden` preserva os filtros da tela. */
export function SearchForm({ label, query, hidden = {}, action }: { label: string; query?: string; hidden?: Record<string, string | undefined>; action?: string }) {
  return (
    <form method="get" action={action} role="search" className="flex flex-wrap items-end gap-2">
      {Object.entries(hidden).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
      <div className="grid gap-1.5">
        <label htmlFor="q" className="text-sm font-semibold">
          {label}
        </label>
        <input id="q" name="q" type="search" key={query} defaultValue={query} className="min-h-11 w-72 max-w-full rounded-xl border border-input bg-card px-3 text-sm" />
      </div>
      <Button type="submit" className="min-h-11 rounded-full px-5">
        <Search aria-hidden /> Buscar
      </Button>
    </form>
  );
}
