"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Input, Select } from "@/components/ui";
import { KIND_LABELS, PARENT_GUARDIAN, PHOTO_JUDGING, PHOTO_PUBLICITY, RELATION_LABELS, SELF, WAIVER, WAIVER_HASH_FIELD } from "@/lib/consent";
import { PAPER_FIELDS } from "@/lib/consent-display";

const CHOICES = [
  ["yes", "Agreed"],
  ["no", "Declined"],
  ["", "Not on the form"],
];

function AnswerRadios({ kind, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={KIND_LABELS[kind]} className="grid gap-0.5">
      <span className="text-sm font-medium text-stone-700">{KIND_LABELS[kind]}</span>
      <div className="flex flex-wrap gap-x-5">
        {CHOICES.map(([v, label]) => (
          <label key={v || "none"} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input
              type="radio"
              name={PAPER_FIELDS[kind]}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="h-5 w-5 accent-plum-700"
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
}

/**
 * Director's form to record consent given on paper for one contestant. `adult` allows "the contestant"
 * as the signer; `hasWaiver` shows the waiver question; `defaultSigner` prefills the name.
 */
export default function PaperConsentForm({ action, adult, hasWaiver, waiverHash = "", defaultSigner = "" }) {
  const empty = { [WAIVER]: "", [PHOTO_JUDGING]: "", [PHOTO_PUBLICITY]: "" };
  const [answers, setAnswers] = useState(empty);
  const kinds = [...(hasWaiver ? [WAIVER] : []), PHOTO_JUDGING, PHOTO_PUBLICITY];
  return (
    <ActionForm action={action} className="grid gap-4" showSuccess onReset={() => setAnswers(empty)} resetOnSuccess>
      {hasWaiver && <input type="hidden" name={WAIVER_HASH_FIELD} value={waiverHash} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name signed on the form">
          <Input name="signedName" required maxLength={100} autoComplete="off" defaultValue={defaultSigner} />
        </Field>
        <Field label="Who signed" hint={adult ? undefined : "The contestant is under 18 or has no date of birth, so a parent or guardian signs."}>
          <Select name="relation" defaultValue={PARENT_GUARDIAN}>
            <option value={PARENT_GUARDIAN}>{RELATION_LABELS[PARENT_GUARDIAN]}</option>
            {adult && <option value={SELF}>{RELATION_LABELS[SELF]}</option>}
          </Select>
        </Field>
      </div>
      {kinds.map((kind) => (
        <AnswerRadios key={kind} kind={kind} value={answers[kind]} onChange={(v) => setAnswers((a) => ({ ...a, [kind]: v }))} />
      ))}
      <p className="text-xs text-stone-500">
        Keep the signed paper form. This adds to the history; earlier answers stay on record.
      </p>
      <div>
        <SubmitButton variant="secondary" pendingText="Recording…">
          Record paper consent
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
