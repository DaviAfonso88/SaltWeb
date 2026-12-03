"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { AreaField } from "@/components/painel/participantes/Field";
import { Button } from "@/components/ui/button";
import { addContactNote, deleteContactNote } from "@/lib/followup/actions";
import type { FollowupKind } from "@/lib/followup/options";

type Note = { id: string; body: string; author: string | null; createdAt: string };

export function ContactNotes({ kind, id, notes }: { kind: FollowupKind; id: string; notes: Note[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  function add() {
    startTransition(async () => {
      const result = await addContactNote(kind, id, body);
      if (!result.ok) {
        setError([result.error]);
        return;
      }
      setError(undefined);
      setBody("");
      toast.success(result.message ?? "Anotação registrada.");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="grid gap-2"
      >
        <AreaField
          id="anotacao"
          label="Nova anotação"
          hint="O que foi conversado, o que combinaram. Só quem gerencia esta área lê."
          maxLength={1000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={error}
        />
        <Button type="submit" variant="outline" className="min-h-11 w-fit rounded-full" disabled={pending || !body.trim()}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Anotar
        </Button>
      </form>

      {notes.length ? (
        <ol aria-label="Anotações" className="grid gap-2">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 rounded-xl border border-border p-3">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-sm">{n.body}</p>
                <p className="mt-1 text-xs text-text-3">
                  {n.author ?? "Sistema"} · {n.createdAt}
                </p>
              </div>
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" className="size-11 shrink-0 text-destructive" aria-label={`Excluir anotação de ${n.author ?? "Sistema"}, ${n.createdAt}`}>
                    <Trash2 aria-hidden />
                  </Button>
                }
                title="Excluir anotação?"
                description="A anotação será apagada definitivamente."
                confirmLabel="Excluir"
                onConfirm={async () => {
                  const result = await deleteContactNote(kind, n.id);
                  if (result.ok) router.refresh();
                  return result;
                }}
              />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
