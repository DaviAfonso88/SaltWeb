import Link from "next/link";

import { EmptyState } from "@/components/painel/EmptyState";
import { PageHeader } from "@/components/painel/PageHeader";
import { SearchForm } from "@/components/painel/SearchForm";
import { StatusBadge } from "@/components/painel/StatusBadge";
import { requireAnyPermission } from "@/lib/auth/guard";
import { SEARCH_PERMISSIONS } from "@/lib/search/permissions";
import { SEARCH_LIMIT, searchEverything } from "@/lib/search/queries";

export const metadata = { title: "Busca" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireAnyPermission(SEARCH_PERMISSIONS);
  const query = (await searchParams).q?.trim().slice(0, 100) ?? "";
  const ready = query.length >= 2;
  const groups = ready ? await searchEverything(user, query) : [];

  return (
    <>
      <PageHeader title="Busca" description="Procura em tudo o que o seu papel pode ver: inscrições, participantes, visitantes, mensagens e eventos." />
      <div className="mb-6">
        <SearchForm label="Nome, telefone, e-mail ou evento" query={query} action="/painel/busca" />
      </div>

      {groups.length ? (
        <div className="grid max-w-3xl gap-6">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`busca-${g.key}`} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
              <h2 id={`busca-${g.key}`} className="font-display text-lg font-semibold">
                {g.label} <span className="text-sm font-normal text-text-3">{g.more ? `mais de ${SEARCH_LIMIT}` : g.hits.length}</span>
              </h2>
              <ul className="grid divide-y divide-border">
                {g.hits.map((h) => (
                  <li key={h.id}>
                    <Link href={h.href} className="-mx-2 flex min-h-14 flex-wrap items-center justify-between gap-x-3 rounded-xl px-2 py-2 hover:bg-muted">
                      <span className="min-w-0">
                        <span className="block break-words font-semibold">{h.title}</span>
                        <span className="block break-words text-sm text-text-2">{h.detail}</span>
                      </span>
                      {h.flag ? <StatusBadge>{h.flag}</StatusBadge> : null}
                    </Link>
                  </li>
                ))}
              </ul>
              {g.more ? (
                g.allHref ? (
                  <Link href={g.allHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-purple hover:text-purple-dark">
                    Ver todos os resultados
                  </Link>
                ) : (
                  <p className="mt-2 text-sm text-text-3">Mostrando os {SEARCH_LIMIT} mais recentes. Escreva mais do nome para afinar.</p>
                )
              ) : null}
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          title={ready ? "Nada encontrado" : "O que você procura?"}
          description={ready ? `Nenhum resultado para “${query}”. Tente parte do nome ou só os números do telefone.` : "Escreva pelo menos 2 letras ou números."}
        />
      )}
    </>
  );
}
