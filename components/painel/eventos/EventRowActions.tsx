"use client";

import { Settings2, Trash2 } from "lucide-react";
import Link from "next/link";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { PublicationButtons } from "@/components/painel/eventos/PublicationButtons";
import { Button } from "@/components/ui/button";
import { deleteEvent } from "@/lib/events/actions";

type Props = {
  event: { id: string; title: string; publication: "draft" | "published" | "archived"; deletable: boolean };
};

export function EventRowActions({ event }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button asChild variant="ghost" className="min-h-11">
        <Link href={`/painel/eventos/${event.id}/configurar`} aria-label={`Configurar ${event.title}`}>
          <Settings2 aria-hidden />
          <span className="hidden xl:inline">Configurar</span>
        </Link>
      </Button>

      <PublicationButtons event={event} compact />

      {/* Com inscrições, participantes ou gastos o evento não pode ser excluído: arquivar é o caminho. */}
      {event.deletable ? (
        <ConfirmDialog
          trigger={
            <Button variant="ghost" className="min-h-11 text-destructive" aria-label={`Excluir ${event.title}`}>
              <Trash2 aria-hidden />
              <span className="hidden xl:inline">Excluir</span>
            </Button>
          }
          title="Excluir evento?"
          description={`“${event.title}” será excluído definitivamente.`}
          confirmLabel="Excluir"
          onConfirm={() => deleteEvent(event.id)}
        />
      ) : null}
    </div>
  );
}
