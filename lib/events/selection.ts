import type { Permission } from "@/lib/auth/permissions";
import { CHECKIN_VIEW } from "@/lib/checkin/permissions";
import { todayInSaoPaulo } from "@/lib/format";
import { hasFicha } from "@/lib/forms/ficha-config";
import type { FormModelId } from "@/lib/forms/types";

/** Módulo puro: qual evento está aberto nas telas do painel e quais seções ele tem para cada pessoa. */

/** Guarda só o id do último evento aberto, até fechar o navegador: o menu volta para o mesmo evento. */
export const EVENT_COOKIE = "salt-painel-evento";

export type PanelEvent = {
  id: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  locationName: string | null;
  publication: "draft" | "published" | "archived";
  formModel: FormModelId | null;
  registrationOpen: boolean;
  registrationClosesAt: Date | null;
};

export type EventSection = "resumo" | "inscricoes" | "estoque" | "gastos" | "participantes" | "presenca" | "configurar";

export const SECTION_LABEL: Record<EventSection, string> = {
  resumo: "Resumo",
  inscricoes: "Inscrições",
  estoque: "Estoque",
  gastos: "Gastos",
  participantes: "Participantes",
  presenca: "Presença",
  configurar: "Configurar",
};

/** Permissões que dão acesso a alguma seção de evento. */
export const EVENT_PERMISSIONS: Permission[] = ["eventos.gerenciar", "inscricoes.ver", "estoque.ver", "gastos.ver", "participantes.ver", "participantes.presenca"];

export function sectionHref(section: EventSection, eventId: string): string {
  if (section === "resumo") return `/painel/eventos/${eventId}`;
  if (section === "configurar") return `/painel/eventos/${eventId}/configurar`;
  return `/painel/${section}?evento=${eventId}`;
}

/** Seções do evento que a pessoa pode abrir, na ordem das abas. Vazio = ela não tem nada a ver neste evento. */
export function sectionsFor(event: Pick<PanelEvent, "formModel">, permissions: readonly Permission[]): EventSection[] {
  const has = (p: Permission) => permissions.includes(p);
  const sections: EventSection[] = [];
  if (event.formModel && has("inscricoes.ver")) sections.push("inscricoes");
  if (event.formModel === "festa" && (has("estoque.ver") || has("inscricoes.ver"))) sections.push("estoque");
  if (has("gastos.ver")) sections.push("gastos");
  if (hasFicha(event.formModel) && has("participantes.ver")) sections.push("participantes");
  if (hasFicha(event.formModel) && CHECKIN_VIEW.some(has)) sections.push("presenca");
  if (has("eventos.gerenciar")) sections.push("configurar");
  return sections.length ? ["resumo", ...sections] : [];
}

/** O evento ainda não terminou (o dia de hoje conta inteiro). */
export const isCurrentEvent = (event: Pick<PanelEvent, "startsAt" | "endsAt">, now: Date = new Date()) =>
  todayInSaoPaulo(event.endsAt ?? event.startsAt) >= todayInSaoPaulo(now);

export const isRegistrationOpen = (event: PanelEvent, now: Date = new Date()) =>
  event.publication === "published" &&
  event.formModel !== null &&
  event.registrationOpen &&
  (!event.registrationClosesAt || event.registrationClosesAt > now);

/**
 * Evento a mostrar: o pedido no endereço; senão o último aberto; senão o mais próximo de acontecer
 * (publicado antes de rascunho); senão o mais recente que já passou.
 */
export function chooseEvent<T extends PanelEvent>(
  events: T[],
  { requested, remembered, now = new Date() }: { requested?: string; remembered?: string; now?: Date },
): T | null {
  const find = (id?: string) => (id ? events.find((e) => e.id === id) : undefined);
  const picked = find(requested) ?? find(remembered);
  if (picked) return picked;

  const listed = events.filter((e) => e.publication !== "archived");
  const byDate = listed.toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const coming = byDate.filter((e) => isCurrentEvent(e, now));
  return coming.find((e) => e.publication === "published") ?? coming[0] ?? byDate.at(-1) ?? events[0] ?? null;
}
