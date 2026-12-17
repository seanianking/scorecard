import { db } from "@/lib/db";
import { requireHolder } from "@/lib/access";
import { consentStatus } from "@/lib/consent";
import { ENTRY_STATE_LABELS, entryState, MAX_HELD } from "@/lib/holder";
import { photoUrl } from "@/lib/photos";
import { addContestant, withdrawContestant } from "@/app/actions/registration";
import ContestantPhoto from "@/components/ContestantPhoto";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, ButtonLink, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Your entries" };

const STATUS_MESSAGE = {
  SETUP: "The director is still setting things up. Registration will open soon.",
  REGISTRATION: "Registration is open. You can edit your entries until it closes.",
  JUDGING: "Registration is closed and judging is underway. Good luck!",
  COMPLETE: "Judging is complete. Results will appear on each entry once the director publishes them.",
};

const STATE_TONES = { draft: "amber", consent: "amber", registered: "green" };

export default async function YourEntries({ params }) {
  const { id } = await params;
  const { pageant, contestants } = await requireHolder(id);
  const open = pageant.status === "REGISTRATION";
  const published = pageant.resultsPublished && pageant.status === "COMPLETE";

  const ids = contestants.map((c) => c.id);
  const [divisions, consents] = await Promise.all([
    db.ageGroup.findMany({ where: { pageantId: id }, select: { id: true, name: true } }),
    db.consent.findMany({ where: { contestantId: { in: ids } } }),
  ]);
  const divisionName = new Map(divisions.map((d) => [d.id, d.name]));

  return (
    <div className="grid gap-6">
      <Notice tone={published ? "green" : open ? "plum" : "amber"}>
        {published ? "Final results are in. Open an entry to see its results. Thank you for competing!" : STATUS_MESSAGE[pageant.status]}
      </Notice>

      <Panel
        title="Your entries"
        description="Everyone you're registering in this pageant, such as yourself or your children."
        actions={
          open &&
          contestants.length < MAX_HELD && (
            <ActionForm action={addContestant.bind(null, id)}>
              <SubmitButton variant="secondary" pendingText="Adding…">
                Add another contestant
              </SubmitButton>
            </ActionForm>
          )
        }
      >
        <ul className="grid gap-3">
          {contestants.map((c) => {
            const state = entryState(
              c,
              consentStatus(
                consents.filter((r) => r.contestantId === c.id),
                pageant,
                { hasPhoto: Boolean(c.photoKey) },
              ),
            );
            const name = c.displayName || "New entry";
            return (
              <li key={c.id} className="flex flex-col gap-3 rounded-lg border border-stone-200 p-3 sm:flex-row sm:items-center">
                <ContestantPhoto url={photoUrl(c)} name={name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-stone-900">
                    {c.contestantNumber != null && <span className="text-stone-500">#{c.contestantNumber} </span>}
                    {name}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-stone-500">
                    <span>{(c.ageGroupId && divisionName.get(c.ageGroupId)) || "No division yet"}</span>
                    <Badge tone={STATE_TONES[state]}>
                      {!open && state === "draft" ? "Didn't finish registering" : ENTRY_STATE_LABELS[state]}
                    </Badge>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {open && (
                    <ButtonLink href={`/compete/${id}/${c.id}/register`} variant={state === "registered" ? "secondary" : "primary"}>
                      {state === "draft" ? "Register" : state === "consent" ? "Give consent" : "Edit"}
                    </ButtonLink>
                  )}
                  {c.registeredAt && (
                    <ButtonLink href={`/compete/${id}/${c.id}`} variant="secondary">
                      {published ? "Results" : "View"}
                    </ButtonLink>
                  )}
                  {open && (
                    <ActionForm
                      action={withdrawContestant.bind(null, id, c.id)}
                      confirm={`Remove ${c.displayName || "this entry"} from ${pageant.name}? Their answers, photo and consents are deleted.`}
                    >
                      <SubmitButton variant="danger" pendingText="Removing…">
                        Remove
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {open && contestants.length >= MAX_HELD && (
          <p className="mt-3 text-sm text-stone-500">
            One account can register up to {MAX_HELD} contestants. Contact the director for more.
          </p>
        )}
      </Panel>
    </div>
  );
}
