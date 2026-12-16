"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Checkbox, Field, Notice, Textarea } from "@/components/ui";
import { AUDIT_REASON_MAX } from "@/lib/audit";

const STEPS = [
  { key: "SETUP", label: "Setup" },
  { key: "REGISTRATION", label: "Registration" },
  { key: "JUDGING", label: "Judging" },
  { key: "COMPLETE", label: "Complete" },
];

const FORWARD_CONFIRM = {
  REGISTRATION: "Open registration? Invited contestants will be able to sign up and choose their division.",
  JUDGING: "Start judging? Judges will be able to score, and contestants will no longer be able to edit their registration.",
  COMPLETE:
    "Mark complete? Judging closes now and scores are locked. Next, check the results and sign them off before publishing.",
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The pageant's progress bar and the buttons that move it on or back a step.
 * `submission` ({ total, waiting: string[] }) is used while judging: closing judging before every
 * judge has submitted needs a tick and a reason. `signedOff` and `published` word the "back" warning.
 */
export function StatusControl({ status, action, submission, signedOff = false, published = false }) {
  const index = STEPS.findIndex((s) => s.key === status);
  const next = STEPS[index + 1];
  const prev = STEPS[index - 1];
  const closing = next?.key === "COMPLETE";
  const waiting = closing ? (submission?.waiting ?? []) : [];

  const backWarnings = [];
  if (status === "COMPLETE") {
    backWarnings.push("Judges who submitted stay locked until you reopen them on the Scoring tab");
    if (signedOff) backWarnings.push("the sign-off will be cleared");
    if (published) backWarnings.push("results will be hidden from contestants");
  }
  const backConfirm = prev
    ? `Move back to ${prev.label}?${backWarnings.length ? ` ${backWarnings.join(", ")}.` : ""}`
    : undefined;

  return (
    <div>
      <ol className="mb-5 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-col gap-1.5">
            <span className={`h-1.5 rounded-full ${i <= index ? "bg-plum-600" : "bg-stone-200"}`} />
            <span className={`text-xs font-medium ${i === index ? "text-plum-800" : "text-stone-500"}`}>{s.label}</span>
          </li>
        ))}
      </ol>

      {closing && submission && <SubmissionSummary submission={submission} />}

      <div className="flex flex-wrap items-start gap-2">
        {next && closing && waiting.length > 0 ? (
          <CloseAnywayForm action={action} waiting={waiting} />
        ) : (
          next && (
            <ActionForm action={action} confirm={FORWARD_CONFIRM[next.key]}>
              <input type="hidden" name="status" value={next.key} />
              <SubmitButton pendingText="Updating…">
                {next.key === "REGISTRATION" ? "Open registration" : next.key === "JUDGING" ? "Start judging" : "Mark complete"}
              </SubmitButton>
            </ActionForm>
          )
        )}
        {prev && (
          <ActionForm action={action} confirm={backConfirm}>
            <input type="hidden" name="status" value={prev.key} />
            <SubmitButton variant="secondary">Back to {prev.label.toLowerCase()}</SubmitButton>
          </ActionForm>
        )}
      </div>
    </div>
  );
}

function SubmissionSummary({ submission }) {
  const { total, waiting } = submission;
  if (total === 0) {
    return <p className="mb-4 text-sm text-stone-600">No judges have been invited, so there are no scores to wait for.</p>;
  }
  const submitted = total - waiting.length;
  return (
    <div className="mb-4 text-sm">
      <p className="flex flex-wrap items-center gap-2 font-medium text-stone-800">
        {submitted} of {plural(total, "judge")} submitted
        {waiting.length === 0 && <Badge tone="green">Everyone has submitted</Badge>}
      </p>
      {waiting.length > 0 && (
        <p className="mt-0.5 text-stone-600">Still waiting on: {waiting.join(", ")}</p>
      )}
    </div>
  );
}

/** "Mark complete" when some judges haven't submitted: needs a tick and a reason. */
function CloseAnywayForm({ action, waiting }) {
  const [anyway, setAnyway] = useState(false);
  return (
    <ActionForm
      action={action}
      className="flex w-full flex-col gap-3"
      confirm="Close judging now? Judges who haven't submitted won't be able to change their scores, and this will be recorded in the change log."
    >
      <input type="hidden" name="status" value="COMPLETE" />
      <Notice tone="amber">
        {waiting.length === 1 ? "1 judge hasn't" : `${waiting.length} judges haven't`} submitted their scores yet. It's
        best to wait until every judge has submitted, so you know nobody is still scoring. If you need to close judging
        anyway (for example, a judge had to leave), tick the box and say why. The reason is kept in the change log.
      </Notice>
      <Checkbox
        name="closeAnyway"
        label="Close judging anyway"
        checked={anyway}
        onChange={(e) => setAnyway(e.target.checked)}
      />
      {anyway && (
        <Field label="Reason" hint={`Required. Up to ${AUDIT_REASON_MAX} characters.`}>
          <Textarea name="reason" required maxLength={AUDIT_REASON_MAX} rows={3} placeholder="e.g. Judge 3 left early; their scores so far are complete for Teen Miss." />
        </Field>
      )}
      <div>
        <SubmitButton pendingText="Updating…" disabled={!anyway}>
          Mark complete
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/**
 * Publish or unpublish results. Publishing needs the results signed off first: pass `signedOff`
 * when it's known (leave it out to let the server decide).
 */
export function PublishControl({ published, action, signedOff }) {
  const blocked = !published && signedOff === false;
  return (
    <ActionForm
      action={action}
      confirm={published ? "Hide results from contestants?" : "Publish results? Contestants will see their placement, scores and judges' feedback."}
    >
      <input type="hidden" name="publish" value={published ? "false" : "true"} />
      <SubmitButton variant={published ? "secondary" : "primary"} disabled={blocked}>
        {published ? "Unpublish results" : "Publish results to contestants"}
      </SubmitButton>
      {blocked && (
        <p className="mt-2 text-sm text-stone-600">You can publish once the results have been signed off on the Overview tab.</p>
      )}
    </ActionForm>
  );
}

export function DeletePageant({ action, name }) {
  return (
    <ActionForm action={action} confirm={`Permanently delete “${name}” and all its registrations, scores and feedback? This can't be undone.`}>
      <SubmitButton variant="danger">Delete pageant</SubmitButton>
    </ActionForm>
  );
}
