import { formatDay, todayInSaoPaulo } from "@/lib/format";
import { nextStepLabel } from "@/lib/followup/options";

/** Resumo do acompanhamento numa linha de lista. */
export function OwnerCell({ name, nextStep, followUpOn }: { name: string | null; nextStep?: string | null; followUpOn: string | null }) {
  const step = nextStepLabel(nextStep);
  const due = followUpOn && followUpOn <= todayInSaoPaulo();
  return (
    <span className="grid">
      <span className={name ? "font-medium" : "text-text-3"}>{name ?? "Ninguém"}</span>
      {step ? <span className="text-xs text-text-3">{step}</span> : null}
      {followUpOn ? <span className={due ? "text-xs font-semibold text-warning" : "text-xs text-text-3"}>Retomar em {formatDay(followUpOn)}</span> : null}
    </span>
  );
}
