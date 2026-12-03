"use client";

import { BadgeCheck, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/painel/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { deleteRegistration, setRegistrationStatus } from "@/lib/registrations/actions";

type Status = "pending" | "confirmed" | "cancelled";

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "pending", label: "Pendente" },
  { value: "confirmed", label: "Confirmada" },
  { value: "cancelled", label: "Cancelada" },
];

export function RegistrationActions({
  id,
  eventId,
  name,
  status,
  settled,
  canManage,
  children,
}: {
  id: string;
  eventId: string;
  name: string;
  status: Status;
  /** O pagamento já está completo. */
  settled: boolean;
  canManage: boolean;
  /** Painel de pagamento, mostrado entre a situação e a exclusão. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const settledPending = status === "pending" && settled;

  function changeStatus(next: Status) {
    startTransition(async () => {
      const result = await setRegistrationStatus(id, next);
      if (result.ok) {
        toast.success(result.message ?? "Situação atualizada.");
        router.refresh();
      } else toast.error(result.error);
    });
  }

  return (
    <div className="grid gap-6">
      <section aria-labelledby="situacao-titulo" className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 id="situacao-titulo" className="font-display text-lg font-semibold">
          Situação
        </h2>
        <div role="group" aria-labelledby="situacao-titulo" className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((o) => (
            <Button
              key={o.value}
              type="button"
              variant={status === o.value ? "default" : "outline"}
              aria-pressed={status === o.value}
              disabled={!canManage || pending}
              onClick={() => changeStatus(o.value)}
              className="min-h-11 rounded-full"
            >
              {o.label}
            </Button>
          ))}
        </div>
        {settledPending && canManage ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-success-tint px-4 py-3">
            <p className="text-sm">O pagamento está completo e a inscrição continua pendente.</p>
            <Button type="button" className="min-h-11 rounded-full" disabled={pending} onClick={() => changeStatus("confirmed")}>
              <BadgeCheck aria-hidden /> Confirmar inscrição
            </Button>
          </div>
        ) : null}
      </section>

      {children}

      {canManage ? (
        <div>
          <ConfirmDialog
            trigger={
              <Button variant="outline" className="min-h-11 rounded-full text-destructive">
                <Trash2 aria-hidden /> Excluir inscrição
              </Button>
            }
            title="Excluir inscrição?"
            description={`A inscrição de ${name} será excluída definitivamente. Para só tirar da contagem, use a situação “Cancelada”.`}
            confirmLabel="Excluir"
            onConfirm={async () => {
              const result = await deleteRegistration(id);
              if (result.ok) router.push(`/painel/inscricoes?evento=${eventId}`);
              return result;
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
