import type { Permission } from "@/lib/auth/permissions";

/** Ver a lista de presença. Quem só tem `participantes.presenca` enxerga nome e número, nada mais do cadastro. */
export const CHECKIN_VIEW: Permission[] = ["participantes.presenca", "participantes.ver"];
/** Marcar e desmarcar chegada. */
export const CHECKIN_MARK: Permission[] = ["participantes.presenca", "participantes.editar"];
