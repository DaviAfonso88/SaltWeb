import { cn } from "@/lib/utils";

type Tone = "neutral" | "success" | "warning" | "danger" | "brand";
export type StatusTone = Tone;

const TONES: Record<Tone, string> = {
  neutral: "bg-muted text-text-2",
  success: "bg-success-tint text-success",
  warning: "bg-warning-tint text-warning",
  danger: "bg-destructive/10 text-destructive",
  brand: "bg-purple-tint text-purple-dark",
};

export function StatusBadge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const REGISTRATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Pendente", tone: "warning" },
  confirmed: { label: "Confirmada", tone: "success" },
  cancelled: { label: "Cancelada", tone: "neutral" },
};

export const PUBLICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Rascunho", tone: "warning" },
  published: { label: "Publicado", tone: "success" },
  archived: { label: "Arquivado", tone: "neutral" },
};

/** Situação de uma mensagem para quem cuida do atendimento: o que conta é a resposta, não a leitura. */
export function messageStatus(m: { status: "new" | "read" | "archived"; answeredAt: Date | null }): { label: string; tone: Tone } {
  if (m.status === "archived") return { label: "Arquivada", tone: "neutral" };
  if (m.answeredAt) return { label: "Respondida", tone: "success" };
  return m.status === "new" ? { label: "Nova", tone: "brand" } : { label: "Aguardando resposta", tone: "warning" };
}

export const VISITOR_STATUS: Record<string, { label: string; tone: Tone }> = {
  new: { label: "Novo", tone: "brand" },
  contacted: { label: "Contatado", tone: "success" },
  archived: { label: "Arquivado", tone: "neutral" },
};
