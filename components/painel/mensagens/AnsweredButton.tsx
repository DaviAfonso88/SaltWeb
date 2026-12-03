"use client";

import { CheckCheck, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { setMessageAnswered } from "@/lib/messages/actions";

export function AnsweredButton({ id, name, answered }: { id: string; name: string; answered: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      const result = await setMessageAnswered(id, !answered);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Atualizado.");
      router.refresh();
    });
  }

  return (
    <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={toggle}>
      {answered ? <RotateCcw aria-hidden /> : <CheckCheck aria-hidden />}
      {answered ? "Voltar a aguardar" : "Marcar respondida"}
      <span className="sr-only">: mensagem de {name}</span>
    </Button>
  );
}
