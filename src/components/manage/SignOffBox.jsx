"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Notice } from "@/components/ui";
import LocalTime from "@/components/manage/AuditLogTime";

/**
 * Final sign-off of the results (ROADMAP item 4). Shows who signed off once done; otherwise a form
 * asking for the director's full name and a tick to confirm they've checked the results.
 * `outOfRange` is the number of scores outside their category's range, shown as a warning.
 */
export default function SignOffBox({ action, signedOffAt, signedOffName, outOfRange = 0, resultsHref }) {
  if (signedOffAt) {
    return (
      <Notice tone="green">
        <p className="font-medium">
          Signed off by {signedOffName || "the director"} on <LocalTime value={signedOffAt} format="long" />
        </p>
        <p className="mt-0.5">These results are final. You can publish them to contestants below.</p>
      </Notice>
    );
  }

  return (
    <div className="rounded-lg border border-plum-200 bg-plum-50 p-4">
      <h3 className="font-semibold text-stone-900">Sign off the results</h3>
      <p className="mt-1 text-sm text-stone-600">
        Check the rankings on the{" "}
        {resultsHref ? (
          <Link href={resultsHref} className="font-medium text-plum-700 underline">
            Results tab
          </Link>
        ) : (
          "Results tab"
        )}
        , then sign off to confirm they're final. You need to sign off before you can publish results. Your name and
        the time are recorded in the change log.
      </p>
      {outOfRange > 0 && (
        <div className="mt-3">
          <Notice tone="amber">
            {outOfRange === 1 ? "1 score doesn't" : `${outOfRange} scores don't`} fit the current score range. Check
            these on the Results tab before you sign off.
          </Notice>
        </div>
      )}
      <ActionForm action={action} className="mt-4 flex flex-col gap-3">
        <Field label="Your full name">
          <Input name="name" required maxLength={100} autoComplete="name" className="sm:max-w-sm" />
        </Field>
        <Checkbox name="confirm" required label="I've checked these results" />
        <div>
          <SubmitButton pendingText="Signing off…">Sign off results</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
