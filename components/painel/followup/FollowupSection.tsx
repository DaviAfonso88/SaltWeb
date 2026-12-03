import { can, type SessionUser } from "@/lib/auth/guard";
import { formatDateTime, formatDay } from "@/lib/format";
import { FOLLOWUP_PERMISSION, nextStepLabel, type FollowupKind } from "@/lib/followup/options";
import { getFollowup, listAssignees, listContactNotes } from "@/lib/followup/queries";

import { ContactNotes } from "./ContactNotes";
import { FollowupForm } from "./FollowupForm";

/** Responsável, próximo passo e anotações. Quem só vê a área lê o responsável e o próximo passo, nunca as anotações. */
export async function FollowupSection({ user, kind, id }: { user: SessionUser; kind: FollowupKind; id: string }) {
  const canManage = can(user, FOLLOWUP_PERMISSION[kind]);
  const [followup, assignees, notes] = await Promise.all([
    getFollowup(kind, id),
    canManage ? listAssignees(kind) : [],
    canManage ? listContactNotes(kind, id) : [],
  ]);

  return (
    <section aria-labelledby="acompanhamento-titulo" className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 id="acompanhamento-titulo" className="font-display text-lg font-semibold">
        Acompanhamento
      </h2>

      {canManage ? (
        <>
          <FollowupForm
            key={followup?.updatedAt.getTime() ?? 0}
            kind={kind}
            id={id}
            userId={user.id}
            assignees={assignees}
            initial={{ assigneeId: followup?.assigneeId ?? "", nextStep: followup?.nextStep ?? "", followUpOn: followup?.followUpOn ?? "" }}
          />
          <div className="border-t border-border pt-4">
            <ContactNotes kind={kind} id={id} notes={notes.map((n) => ({ ...n, createdAt: formatDateTime(n.createdAt) }))} />
          </div>
        </>
      ) : (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-text-3">Responsável</dt>
            <dd className="m-0 font-medium">{followup?.assigneeName ?? "Ninguém"}</dd>
          </div>
          {kind === "visitor" ? (
            <div>
              <dt className="text-[13px] text-text-3">Próximo passo</dt>
              <dd className="m-0 font-medium">{nextStepLabel(followup?.nextStep) ?? "—"}</dd>
            </div>
          ) : null}
          {followup?.followUpOn ? (
            <div>
              <dt className="text-[13px] text-text-3">Retomar em</dt>
              <dd className="m-0 font-medium">{formatDay(followup.followUpOn)}</dd>
            </div>
          ) : null}
        </dl>
      )}
    </section>
  );
}
