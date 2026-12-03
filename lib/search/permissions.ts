import type { Permission } from "@/lib/auth/permissions";
import { EVENT_PERMISSIONS } from "@/lib/events/selection";

/** Quem tem alguma destas encontra algo na busca geral. */
export const SEARCH_PERMISSIONS: Permission[] = ["visitantes.ver", "mensagens.ver", ...EVENT_PERMISSIONS];
