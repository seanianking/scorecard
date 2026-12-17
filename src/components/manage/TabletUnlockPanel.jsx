// Director's tablet unlock code for judge lock mode (ROADMAP item 9). Server component: shown on the
// director-only Contestants & judges page.

import { setTabletUnlockCode } from "@/app/actions/tablet";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Panel } from "@/components/ui";

/** "482913" -> "482 913" so it's easy to read out. */
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

export default function TabletUnlockPanel({ pageantId, code }) {
  const action = setTabletUnlockCode.bind(null, pageantId);
  return (
    <Panel
      title="Tablet lock"
      description="Judges can lock their tablet so a stray tap or swipe can't take it off the score sheet. They choose their own PIN to unlock it."
    >
      <div className="grid gap-4 text-sm text-stone-700">
        <p>
          If a judge forgets their lock PIN, this code unlocks any judge tablet for this pageant. Keep it to yourself
          and read it out only when needed.
        </p>
        {code ? (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Tablet unlock code</p>
              <p className="font-mono text-4xl font-bold tracking-widest text-stone-900">{spaced(code)}</p>
            </div>
            <ActionForm
              action={action}
              showSuccess
              confirm="Change the tablet unlock code? A tablet picks up the new code when its unlock pad is opened while it's online. A tablet that's offline then still takes the old code."
            >
              <SubmitButton variant="secondary" pendingText="Changing…">
                Change code
              </SubmitButton>
            </ActionForm>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <p className="font-medium text-stone-500">No code yet.</p>
            <ActionForm action={action} showSuccess>
              <SubmitButton pendingText="Creating…">Create unlock code</SubmitButton>
            </ActionForm>
          </div>
        )}
        <p className="text-stone-500">
          Create the code before judging starts, while tablets are online, so every tablet has it. Lock mode guards
          against accidents; for a full lock on an iPad, also turn on Guided Access (Settings → Accessibility →
          Guided Access).
        </p>
      </div>
    </Panel>
  );
}
