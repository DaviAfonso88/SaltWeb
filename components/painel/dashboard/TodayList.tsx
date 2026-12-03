import { ArrowRight, Banknote, CalendarCheck, ClipboardList, Mail, PhoneForwarded, Receipt, ShieldAlert, UserCheck, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";

import type { TodayItem, TodayKind } from "@/lib/dashboard/today";
import { cn } from "@/lib/utils";

const ICONS: Record<TodayKind, LucideIcon> = {
  presence: CalendarCheck,
  mine: UserCheck,
  followup: PhoneForwarded,
  overdue: Banknote,
  guardian: ShieldAlert,
  message: Mail,
  visitor: UserPlus,
  registration: ClipboardList,
  reimbursement: Receipt,
};

const URGENT: TodayKind[] = ["overdue", "guardian"];

export function TodayList({ items }: { items: TodayItem[] }) {
  return (
    <section aria-labelledby="hoje-titulo" className="mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 id="hoje-titulo" className="font-display text-lg font-semibold">
        O que fazer hoje
      </h2>
      {items.length ? (
        <ul className="mt-2 grid gap-x-6 md:grid-cols-2">
          {items.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <li key={item.key} className="border-t border-border first:border-t-0 md:[&:nth-child(2)]:border-t-0">
                <Link href={item.href} className="group -mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-muted">
                  <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-xl", URGENT.includes(item.kind) ? "bg-warning-tint text-warning" : "bg-purple-tint text-purple-dark")}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{item.title}</span>
                    <span className="block break-words text-sm text-text-2">{item.detail}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-text-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl bg-success-tint p-3 text-sm text-success">Nada esperando por você hoje.</p>
      )}
    </section>
  );
}
