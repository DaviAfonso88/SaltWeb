import Link from "next/link";

import { DataTable, type Column } from "@/components/painel/DataTable";
import { EmptyState } from "@/components/painel/EmptyState";
import { OwnerCell } from "@/components/painel/followup/OwnerCell";
import { AnsweredButton } from "@/components/painel/mensagens/AnsweredButton";
import { PageHeader } from "@/components/painel/PageHeader";
import { Pagination, parsePage } from "@/components/painel/Pagination";
import { SearchForm } from "@/components/painel/SearchForm";
import { messageStatus, StatusBadge } from "@/components/painel/StatusBadge";
import { can, requirePermission } from "@/lib/auth/guard";
import { formatDateTime } from "@/lib/format";
import { OWNER_FILTERS, OWNER_LABEL } from "@/lib/followup/options";
import { listMessages, MESSAGE_KINDS, MESSAGE_VIEWS, type MessageKind, type MessageView } from "@/lib/messages/queries";
import { cn } from "@/lib/utils";

export const metadata = { title: "Mensagens" };

type Row = Awaited<ReturnType<typeof listMessages>>["rows"][number];

const KIND_LABEL: Record<MessageKind, string> = { contato: "Contato", servir: "Quero servir" };
const VIEW_LABEL: Record<MessageView, string> = { aguardando: "Aguardando resposta", respondidas: "Respondidas", arquivadas: "Arquivadas" };

type SearchParams = { tipo?: string; situacao?: string; resp?: string; q?: string; page?: string };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("mensagens.ver");
  const canManage = can(user, "mensagens.gerenciar");
  const sp = await searchParams;
  const kind = MESSAGE_KINDS.find((k) => k === sp.tipo);
  const view = MESSAGE_VIEWS.find((v) => v === sp.situacao);
  const owner = OWNER_FILTERS.find((o) => o === sp.resp);
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const page = parsePage(sp.page);
  const { rows, total } = await listMessages({ kind, view, owner, userId: user.id, q, page });
  const filtered = Boolean(kind || view || owner || q);

  const href = (extra: { tipo?: string; situacao?: string; resp?: string }) => {
    const p = new URLSearchParams();
    const t = "tipo" in extra ? extra.tipo : kind;
    const s = "situacao" in extra ? extra.situacao : view;
    if (t) p.set("tipo", t);
    if (s) p.set("situacao", s);
    const r = "resp" in extra ? extra.resp : owner;
    if (r) p.set("resp", r);
    if (q) p.set("q", q);
    const qs = p.toString();
    return qs ? `/painel/mensagens?${qs}` : "/painel/mensagens";
  };
  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium",
      active ? "border-primary bg-purple-tint text-purple-dark" : "border-border bg-card text-text-2 hover:bg-muted",
    );

  const columns: Column<Row>[] = [
    {
      key: "from",
      header: "De",
      cell: (m) => (
        <Link href={`/painel/mensagens/${m.id}`} className={cn("text-foreground underline-offset-2 hover:underline", m.status === "new" ? "font-bold" : "font-medium")}>
          {m.name}
        </Link>
      ),
    },
    { key: "kind", header: "Tipo", cell: (m) => KIND_LABEL[m.kind] },
    {
      key: "preview",
      header: "Resumo",
      hideOnMobile: true,
      cell: (m) => <span className="line-clamp-1 max-w-xs text-text-2">{m.body ?? m.ministry ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Situação",
      cell: (m) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge tone={messageStatus(m).tone}>{messageStatus(m).label}</StatusBadge>
          {m.emailError ? <StatusBadge tone="danger">E-mail não enviado</StatusBadge> : null}
        </div>
      ),
    },
    { key: "owner", header: "Responsável", cell: (m) => <OwnerCell name={m.assigneeName} followUpOn={m.followUpOn} /> },
    { key: "date", header: "Recebida em", cell: (m) => formatDateTime(m.createdAt) },
    ...(canManage
      ? [
          {
            key: "answer",
            header: "Resposta",
            cell: (m: Row) =>
              m.answeredAt || m.status === "archived" ? (
                <span className="text-text-3">{m.answeredByLabel ?? "—"}</span>
              ) : (
                <AnsweredButton id={m.id} name={m.name} answered={false} />
              ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="Mensagens" description="Contatos e interessados em servir, recebidos pelo site. A mensagem sai do aviso quando é respondida ou arquivada." />

      <div className="mb-4 grid gap-3">
        <SearchForm label="Buscar por nome, telefone ou texto" query={q} hidden={{ tipo: kind, situacao: view, resp: owner }} />
        <nav aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
          <Link href={href({ tipo: undefined })} aria-current={!kind ? "page" : undefined} className={chip(!kind)}>
            Todos os tipos
          </Link>
          {MESSAGE_KINDS.map((k) => (
            <Link key={k} href={href({ tipo: k })} aria-current={kind === k ? "page" : undefined} className={chip(kind === k)}>
              {KIND_LABEL[k]}
            </Link>
          ))}
        </nav>
        <nav aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
          <Link href={href({ situacao: undefined })} aria-current={!view ? "page" : undefined} className={chip(!view)}>
            Todas
          </Link>
          {MESSAGE_VIEWS.map((v) => (
            <Link key={v} href={href({ situacao: v })} aria-current={view === v ? "page" : undefined} className={chip(view === v)}>
              {VIEW_LABEL[v]}
            </Link>
          ))}
        </nav>
        <nav aria-label="Filtrar por responsável" className="flex flex-wrap gap-2">
          <Link href={href({ resp: undefined })} aria-current={!owner ? "page" : undefined} className={chip(!owner)}>
            Qualquer responsável
          </Link>
          {OWNER_FILTERS.map((o) => (
            <Link key={o} href={href({ resp: o })} aria-current={owner === o ? "page" : undefined} className={chip(owner === o)}>
              {OWNER_LABEL[o]}
            </Link>
          ))}
        </nav>
      </div>

      {rows.length ? (
        <>
          <DataTable columns={columns} rows={rows} rowKey={(m) => m.id} caption="Mensagens recebidas" />
          <Pagination page={page} total={total} basePath="/painel/mensagens" params={{ tipo: kind, situacao: view, resp: owner, q }} />
        </>
      ) : (
        <EmptyState
          title={filtered ? "Nenhuma mensagem com esses filtros" : "Nenhuma mensagem"}
          description={filtered ? "Tente limpar a busca ou trocar os filtros." : "Quando alguém escrever pelo site, aparece aqui."}
        />
      )}
    </>
  );
}
