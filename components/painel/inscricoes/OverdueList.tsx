import Link from "next/link";

import { DataTable, type Column } from "@/components/painel/DataTable";
import { EmptyState } from "@/components/painel/EmptyState";
import { WhatsappButton } from "@/components/painel/WhatsappButton";
import { formatCurrency, formatDay } from "@/lib/format";
import type { OverdueRow } from "@/lib/registrations/overdue";
import { chargeWhatsappUrl } from "@/lib/registrations/whatsapp";

const columns: Column<OverdueRow>[] = [
  {
    key: "name",
    header: "Nome",
    cell: (r) => (
      <Link href={`/painel/inscricoes/${r.id}`} className="font-semibold text-foreground underline-offset-2 hover:underline">
        {r.name} <span className="font-normal tabular-nums text-text-3">nº {r.number}</span>
      </Link>
    ),
  },
  {
    key: "cents",
    header: "Atrasado",
    cell: (r) => (
      <span className="grid">
        <span className="font-semibold tabular-nums">{formatCurrency(r.cents)}</span>
        <span className="text-xs text-text-3">{r.count === 1 ? "1 parcela" : `${r.count} parcelas`}</span>
      </span>
    ),
  },
  { key: "since", header: "Venceu em", cell: (r) => <span className="tabular-nums">{formatDay(r.since)}</span> },
  { key: "phone", header: "Telefone", cell: (r) => r.phone },
  {
    key: "charge",
    header: "Cobrança",
    cell: (r) => <WhatsappButton href={chargeWhatsappUrl(r)} name={r.name} label="Cobrar" />,
  },
];

/** Quem está com pagamento vencido, do atraso mais antigo para o mais novo, com a cobrança pronta no WhatsApp. */
export function OverdueList({ rows }: { rows: OverdueRow[] }) {
  if (!rows.length) {
    return <EmptyState title="Ninguém em atraso" description="Parcelas vencidas sem baixa aparecem aqui. O vencimento é definido no evento ou em cada inscrição." />;
  }
  const total = rows.reduce((sum, r) => sum + r.cents, 0);
  return (
    <div className="grid gap-3">
      <p className="text-sm text-text-2">
        <strong className="font-semibold text-foreground">{formatCurrency(total)}</strong> em atraso, em {rows.length}{" "}
        {rows.length === 1 ? "inscrição" : "inscrições"}. “Cobrar” abre o WhatsApp com a mensagem e a chave Pix; o envio é seu.
      </p>
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption="Inscrições com pagamento atrasado" />
    </div>
  );
}
