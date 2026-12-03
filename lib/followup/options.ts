/** Módulo puro: acompanhamento de visitantes e mensagens. */
import type { Permission } from "@/lib/auth/permissions";

export const FOLLOWUP_KINDS = ["visitor", "message"] as const;
export type FollowupKind = (typeof FOLLOWUP_KINDS)[number];

/** Quem pode cuidar (ser responsável, anotar) é quem gerencia a área. */
export const FOLLOWUP_PERMISSION: Record<FollowupKind, Permission> = {
  visitor: "visitantes.gerenciar",
  message: "mensagens.gerenciar",
};

/** Próximo passo com um visitante. */
export const NEXT_STEPS = [
  { value: "convidar_sexta", label: "Convidar para a próxima sexta" },
  { value: "convidar_celula", label: "Convidar para uma célula" },
  { value: "em_celula", label: "Já participa de uma célula" },
  { value: "convidar_discipulado", label: "Convidar para o discipulado" },
  { value: "em_discipulado", label: "Já está em discipulado" },
] as const;

export const NEXT_STEP_VALUES = NEXT_STEPS.map((s) => s.value) as [string, ...string[]];

export const nextStepLabel = (value: string | null | undefined) => NEXT_STEPS.find((s) => s.value === value)?.label ?? null;

export const OWNER_FILTERS = ["eu", "ninguem"] as const;
export type OwnerFilter = (typeof OWNER_FILTERS)[number];
export const OWNER_LABEL: Record<OwnerFilter, string> = { eu: "Comigo", ninguem: "Sem responsável" };
