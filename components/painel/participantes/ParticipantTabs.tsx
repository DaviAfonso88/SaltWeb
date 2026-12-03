import { LinkTabs } from "@/components/painel/LinkTabs";

export type ParticipantTab = "cadastro" | "responsaveis" | "saude" | "historico";

export type TabItem = { key: ParticipantTab; label: string; flag?: string };

/**
 * Abas do participante (`?aba=`): a página só carrega o que a aba mostra, então a consulta à ficha de saúde
 * (dado sensível, auditada) acontece apenas quando a aba “Ficha de saúde” é aberta.
 */
export function ParticipantTabs({ participantId, tabs, active }: { participantId: string; tabs: TabItem[]; active: ParticipantTab }) {
  return (
    <LinkTabs
      label="Seções do participante"
      active={active}
      tabs={tabs.map((t) => ({ ...t, href: `/painel/participantes/${participantId}?aba=${t.key}` }))}
    />
  );
}
