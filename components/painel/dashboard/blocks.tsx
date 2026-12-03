import Link from "next/link";

import { cn } from "@/lib/utils";

/** Cartão com título e atalho para a área completa. */
export function Panel({
  id,
  title,
  link,
  children,
  className,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5", className)}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 id={id} className="font-display text-lg font-semibold">
          {title}
        </h2>
        {link ? (
          <Link href={link.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-purple hover:text-purple-dark">
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export type ActivityItem = { key: string; title: string; detail: string; meta?: string; href?: string };

export function ActivityList({ items, empty }: { items: ActivityItem[]; empty: string }) {
  if (!items.length) return <p className="py-2 text-sm text-text-3">{empty}</p>;
  return (
    <ul className="grid divide-y divide-border">
      {items.map((item) => {
        const content = (
          <>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{item.title}</span>
              <span className="block truncate text-xs text-text-3">{item.detail}</span>
            </span>
            {item.meta ? <span className="shrink-0 text-xs font-medium text-text-2">{item.meta}</span> : null}
          </>
        );
        const row = "flex min-h-14 items-center justify-between gap-3 py-2";
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className={cn(row, "-mx-2 rounded-xl px-2 hover:bg-muted")}>
                {content}
              </Link>
            ) : (
              <div className={row}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
