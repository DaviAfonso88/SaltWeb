"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setRegistrationOpen } from "@/lib/events/actions";

/** Abre e fecha as inscrições do evento com um toque. */
export function RegistrationToggle({ eventId, open, hint }: { eventId: string; open: boolean; hint?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    startTransition(async () => {
      const result = await setRegistrationOpen(eventId, next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Atualizado.");
      router.refresh();
    });
  }

  return (
    <div>
      <div className="flex min-h-11 items-center gap-3">
        <Switch id="inscricoes-abertas" checked={open} disabled={pending} onCheckedChange={change} aria-describedby={hint ? "inscricoes-dica" : undefined} />
        <Label htmlFor="inscricoes-abertas" className="cursor-pointer text-sm font-medium">
          Receber inscrições pelo site
        </Label>
      </div>
      {hint ? (
        <p id="inscricoes-dica" className="text-xs text-text-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
