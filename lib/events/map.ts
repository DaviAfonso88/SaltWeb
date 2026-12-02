/**
 * Link do mapa de um evento. O Google Maps tem dois tipos: o de compartilhar (abre no navegador) e o de
 * incorporar (`/maps/embed?pb=…`), que só funciona dentro de um iframe e dá erro se aberto direto.
 */

const GOOGLE_HOSTS = new Set(["google.com", "www.google.com", "maps.google.com", "google.com.br", "www.google.com.br"]);

/** Aceita o código `<iframe …>` inteiro copiado de "Incorporar um mapa" e devolve só o endereço. */
export function extractMapUrl(input: string): string {
  const src = /<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i.exec(input)?.[1];
  return (src ?? input).trim().replace(/&amp;/g, "&");
}

function parseEmbed(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !GOOGLE_HOSTS.has(url.hostname)) return null;
  const isEmbed = url.pathname.startsWith("/maps/embed") || url.searchParams.get("output") === "embed";
  return isEmbed ? url : null;
}

/** Endereço que abre no navegador para o local de um mapa incorporado. */
function openUrl(embed: URL, location: string): string {
  const pb = embed.searchParams.get("pb") ?? "";
  // `!1s0x…:0x…` identifica o lugar; a segunda metade é o `cid` dele no Google Maps.
  const placeId = /!1s0x[0-9a-f]+(?::|%3A)(0x[0-9a-f]+)/i.exec(pb)?.[1];
  if (placeId) return `https://www.google.com/maps?cid=${BigInt(placeId).toString()}`;

  const placeName = /!2s([^!]+)/.exec(pb)?.[1];
  const query = location || placeName || embed.searchParams.get("q");
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : "https://www.google.com/maps";
}

export type EventMap = {
  /** Endereço do iframe; nulo quando o link salvo é um link comum. */
  embedUrl: string | null;
  /** Destino do botão "Como chegar". */
  linkUrl: string;
};

export function resolveEventMap(event: {
  locationMapUrl: string | null;
  locationName: string | null;
  locationAddress: string | null;
}): EventMap | null {
  if (!event.locationMapUrl) return null;
  const value = extractMapUrl(event.locationMapUrl);
  const embed = parseEmbed(value);
  if (!embed) return { embedUrl: null, linkUrl: value };
  const location = [event.locationName, event.locationAddress].filter(Boolean).join(", ");
  return { embedUrl: embed.href, linkUrl: openUrl(embed, location) };
}
