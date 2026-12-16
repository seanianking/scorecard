"use client";

import { useRef } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Textarea } from "@/components/ui";
import { AUDIT_REASON_MAX } from "@/lib/audit";

/**
 * "Reopen" for a judge who has submitted: lets them change scores again. Opens a dialog asking for
 * a reason, which is kept in the change log. (A dialog rather than an inline form, because the
 * grid's header scrolls sideways and would clip anything that pops out of it.)
 */
export default function ScoringReopen({ action, judgeName }) {
  const dialog = useRef(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-11 items-center rounded-md border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
      >
        Reopen
      </button>
      <dialog
        ref={dialog}
        className="w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-stone-200 p-0 text-left normal-case tracking-normal shadow-xl backdrop:bg-stone-900/40"
      >
        <div className="p-5">
          <h2 className="font-semibold text-stone-900">Reopen {judgeName}&rsquo;s scores?</h2>
          <p className="mt-1 text-sm font-normal text-stone-600">
            {judgeName} will be able to change their scores again, and will need to submit again when they&rsquo;re
            done. Say why; the reason is kept in the change log.
          </p>
          <ActionForm action={action} resetOnSuccess className="mt-4 flex flex-col gap-3">
            <Field label="Reason" hint={`Required. Up to ${AUDIT_REASON_MAX} characters.`}>
              <Textarea
                name="reason"
                required
                maxLength={AUDIT_REASON_MAX}
                rows={3}
                placeholder="e.g. Contestant #12 was scored in the wrong division."
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <SubmitButton pendingText="Reopening…">Reopen scores</SubmitButton>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </ActionForm>
        </div>
      </dialog>
    </>
  );
}
