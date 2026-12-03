"use client";

import { useEffect } from "react";

import { EVENT_COOKIE } from "@/lib/events/selection";

/**
 * Lembra o evento aberto para os atalhos do menu. É gravado no navegador, e não no servidor, porque o Next
 * pré-carrega links de outros eventos: só conta o que foi aberto de fato.
 */
export function RememberEvent({ id }: { id: string }) {
  useEffect(() => {
    document.cookie = `${EVENT_COOKIE}=${id}; path=/painel; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }, [id]);
  return null;
}
