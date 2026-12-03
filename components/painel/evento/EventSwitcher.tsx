"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type SwitcherGroup = { label: string; items: { id: string; title: string; date: string; href: string }[] };

/** Troca de evento sem sair da seção aberta. */
export function EventSwitcher({ groups, current }: { groups: SwitcherGroup[]; current: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="min-h-11 rounded-full">
          Trocar evento <ChevronsUpDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-2rem)] rounded-xl">
        {groups.map((group) => (
          <DropdownMenuGroup key={group.label}>
            <DropdownMenuLabel className="text-xs text-text-3">{group.label}</DropdownMenuLabel>
            {group.items.map((item) => {
              const selected = item.id === current;
              return (
                <DropdownMenuItem key={item.id} asChild className="min-h-11 cursor-pointer rounded-lg">
                  <Link href={item.href} aria-current={selected ? "true" : undefined}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate", selected && "font-semibold")}>{item.title}</span>
                      <span className="block text-xs text-text-3">{item.date}</span>
                    </span>
                    {selected ? <Check aria-hidden /> : null}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
