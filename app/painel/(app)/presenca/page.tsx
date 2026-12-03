import { EmptyState } from "@/components/painel/EmptyState";
import { EventHeader, SectionBar } from "@/components/painel/evento/EventHeader";
import { PageHeader } from "@/components/painel/PageHeader";
import { AttendanceList } from "@/components/painel/presenca/AttendanceList";
import { can, canAny, requireAnyPermission } from "@/lib/auth/guard";
import { CHECKIN_MARK, CHECKIN_VIEW } from "@/lib/checkin/permissions";
import { listAttendance } from "@/lib/checkin/queries";
import { pickEvent } from "@/lib/events/panel";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Presença" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const user = await requireAnyPermission(CHECKIN_VIEW);
  const sp = await searchParams;

  const { events, event } = await pickEvent(user, "presenca", sp.evento);
  if (!event) {
    return (
      <>
        <PageHeader title="Presença" />
        <EmptyState title="Nenhum evento com lista de presença" description="A lista existe nos eventos de Acampamento e de Projetos." />
      </>
    );
  }

  const canView = can(user, "participantes.ver");
  const rows = await listAttendance(event.id, { guardians: canView, payments: can(user, "inscricoes.ver") });
  const canMark = canAny(user, CHECKIN_MARK);

  return (
    <>
      <EventHeader user={user} events={events} event={event} section="presenca" />
      <SectionBar description={canMark ? "Toque em “Chegou” conforme as pessoas chegam. Inscrições canceladas não aparecem." : "Quem já chegou. Inscrições canceladas não aparecem."} />
      {rows.length ? (
        <AttendanceList
          key={event.id}
          canMark={canMark}
          linkProfiles={canView}
          rows={rows.map(({ arrivedAt, arrivedBy, ...r }) => ({ ...r, arrived: arrivedAt ? `${formatDateTime(arrivedAt)}${arrivedBy ? ` · ${arrivedBy}` : ""}` : null }))}
        />
      ) : (
        <EmptyState title="Ninguém na lista" description="Quando houver participantes neste evento, eles aparecem aqui." />
      )}
    </>
  );
}
