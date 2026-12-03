/** Módulo puro: pode ser usado no navegador e no servidor. */
export type RegistrationStatus = "pending" | "confirmed" | "cancelled";

export const REGISTRATION_STATUSES: RegistrationStatus[] = ["pending", "confirmed", "cancelled"];

/** Máximo de inscrições por ação em grupo (uma página da lista tem 50). */
export const MAX_BULK = 100;
