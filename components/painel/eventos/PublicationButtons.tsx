"use client";

import { Archive, Eye, EyeOff } from "lucide-react";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { setEventPublication } from "@/lib/events/actions";
import { cn } from "@/lib/utils";

type Props = {
  event: { id: string; title: string; publication: "draft" | "published" | "archived" };
  /** Na linha da tabela: só o ícone até caber o texto. */
  compact?: boolean;
};

/** Publicar, despublicar e arquivar. Tudo aqui dá para desfazer. */
export function PublicationButtons({ event, compact = false }: Props) {
  const button = (label: string, icon: React.ReactNode, main = false) => (
    <Button
      variant={compact ? "ghost" : main ? "default" : "outline"}
      className={cn("min-h-11", !compact && "rounded-full")}
      aria-label={`${label} ${event.title}`}
    >
      {icon}
      <span className={cn(compact && "hidden xl:inline")}>{label}</span>
    </Button>
  );

  return (
    <>
      {event.publication !== "published" ? (
        <ConfirmDialog
          trigger={button("Publicar", <Eye aria-hidden />, true)}
          title="Publicar evento?"
          description="O evento passa a aparecer no site público, com o destaque e as inscrições como estavam antes."
          confirmLabel="Publicar"
          tone="default"
          onConfirm={() => setEventPublication(event.id, "published")}
        />
      ) : (
        <ConfirmDialog
          trigger={button("Despublicar", <EyeOff aria-hidden />)}
          title="Despublicar evento?"
          description="O evento sai do site e volta a rascunho. Inscrições não são aceitas enquanto ele não estiver publicado."
          confirmLabel="Despublicar"
          tone="default"
          onConfirm={() => setEventPublication(event.id, "draft")}
        />
      )}

      {event.publication !== "archived" ? (
        <ConfirmDialog
          trigger={button("Arquivar", <Archive aria-hidden />)}
          title="Arquivar evento?"
          description="O evento sai do site e não aceita inscrições. As inscrições já recebidas são mantidas e você pode publicá-lo de novo depois."
          confirmLabel="Arquivar"
          tone="default"
          onConfirm={() => setEventPublication(event.id, "archived")}
        />
      ) : null}
    </>
  );
}
