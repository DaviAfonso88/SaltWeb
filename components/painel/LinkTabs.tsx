"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export type LinkTab = { key: string; label: string; href: string; flag?: string };

/** Abas em que cada uma é um link (a página só carrega o que a aba mostra). No celular a faixa rola até a aba atual. */
export function LinkTabs({ label, tabs, active, className }: { label: string; tabs: LinkTab[]; active: string; className?: string }) {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = nav.current;
    const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && current) el.scrollLeft = current.offsetLeft - el.offsetLeft - 16;
  }, [active]);

  return (
    <nav ref={nav} aria-label={label} className={cn("mb-6 overflow-x-auto border-b border-border", className)}>
      <ul className="flex min-w-max gap-1">
        {tabs.map((tab) => {
          const current = tab.key === active;
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                  current ? "border-primary text-foreground" : "border-transparent text-text-2 hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.flag ? <span className="rounded-md bg-warning-tint px-1.5 py-0.5 text-xs font-semibold text-warning">{tab.flag}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
