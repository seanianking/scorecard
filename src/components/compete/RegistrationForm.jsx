"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";
import { ageOn, formatDate, hasAgeLimits, parseDateInput } from "@/lib/age";
import {
  ADULT_AGE,
  COPPA_AGE,
  MAX_SIGNED_NAME,
  PARENT_GUARDIAN,
  PHOTO_JUDGING_TEXT,
  PHOTO_PUBLICITY_TEXT,
  SELF,
  WAIVER_HASH_FIELD,
  consentHash,
  signingAge,
} from "@/lib/consent";
import { chooseDivision, FIELD } from "@/lib/holder";
import {
  BioQuestionFields,
  birthdayNeeded,
  DivisionRadios,
  OptionalEventChoices,
  toggleId,
} from "@/components/manage/RegisterFields";

const RELATION_CHOICES = [
  [PARENT_GUARDIAN, "I'm their parent or legal guardian"],
  [SELF, `I'm the contestant, ${ADULT_AGE} or older`],
];

function Radio({ name, value, checked, onChange, children, required }) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
        checked ? "border-plum-500 bg-plum-50 text-stone-900" : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
      }`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        required={required}
        className="h-5 w-5 flex-none accent-plum-700"
      />
      <span>{children}</span>
    </label>
  );
}

function Outdated({ state }) {
  if (state !== "outdated") return null;
  return (
    <p className="text-xs font-medium text-amber-800">The wording has changed since this was last answered. Please read it and answer again.</p>
  );
}

/**
 * The account holder's form for one contestant (ROADMAP items 8 and 12). Choosing a date of birth
 * places the contestant in the division their age fits, unless a fitting one was chosen by hand.
 *
 * `consent`: { waiverText, waiver, photoJudging, photoPublicity (consentStatus states),
 *   photoJudgingAgreed, publicity: true | false | null (current answer), photoNeeded }
 */
/** `today` (ISO, from the server) decides who may sign; `asOf` (the event date) decides the division. */
export default function RegistrationForm({ action, contestant, ageGroups, questions, optionalEvents, asOf, today, photoMissing, consent }) {
  const [relation, setRelation] = useState(contestant.holderRelation ?? "");
  const [dob, setDob] = useState(contestant.dateOfBirthInput);
  const [picked, setPicked] = useState(contestant.ageGroupId ?? "");
  const [eventIds, setEventIds] = useState(contestant.eventIds ?? []);
  const [waiver, setWaiver] = useState(consent.waiver === "agreed");
  const [photoOk, setPhotoOk] = useState(consent.photoJudging === "agreed");
  const [publicity, setPublicity] = useState(consent.publicity === true ? "yes" : consent.publicity === false ? "no" : "");

  const dobDate = parseDateInput(dob);
  const age = dobDate ? ageOn(dobDate, asOf) : null;
  const { chosen, placedByAge, fits } = chooseDivision(ageGroups, age, picked);
  const chosenName = ageGroups.find((g) => g.id === chosen)?.name;
  const anyLimits = ageGroups.some(hasAgeLimits);
  const needBirthday = birthdayNeeded(ageGroups, chosen) || relation === SELF;
  const self = relation === SELF;
  const noFit = age !== null && ageGroups.length > 0 && fits.length === 0;
  const ageNow = dobDate ? signingAge(dobDate, today) : null;
  const tooYoung = self && ageNow !== null && ageNow < ADULT_AGE;

  // A signature is needed when an answer changes; the server checks the same thing.
  const unsettled = (state) => state === "missing" || state === "outdated";
  const signatureRequired = Boolean(
    (consent.waiverText && consent.waiver !== "agreed") ||
      unsettled(consent.photoJudging) ||
      unsettled(consent.photoPublicity) ||
      photoOk !== (consent.photoJudging === "agreed") ||
      publicity !== (consent.publicity === true ? "yes" : consent.publicity === false ? "no" : "") ||
      relation !== (contestant.holderRelation ?? ""),
  );

  let divisionHint;
  if (!ageGroups.length) divisionHint = "The director hasn't set up divisions yet. Check back soon.";
  else if (noFit) divisionHint = `No division fits age ${age} on ${formatDate(asOf)}. Contact the director.`;
  else if (age === null && anyLimits) divisionHint = "Enter the date of birth and the right division is chosen for you.";

  return (
    <ActionForm action={action} className="grid gap-6" resetKey={photoMissing}>
      {/* The wording on screen; the server refuses an agreement if the waiver changed meanwhile. */}
      {consent.waiverText && <input type="hidden" name={WAIVER_HASH_FIELD} value={consentHash(consent.waiverText)} />}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-stone-700">Who's filling this in?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {RELATION_CHOICES.map(([value, label]) => (
            <Radio key={value} name={FIELD.relation} value={value} checked={relation === value} onChange={() => setRelation(value)} required>
              {label}
            </Radio>
          ))}
        </div>
        {tooYoung && (
          <p className="text-sm text-amber-800">
            Contestants under {ADULT_AGE} must be registered by a parent or legal guardian.
          </p>
        )}
      </fieldset>

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label={self ? "Your name as it should appear" : "Contestant's name as it should appear"} className="sm:col-span-2">
          <Input name="displayName" required maxLength={100} defaultValue={contestant.displayName} autoComplete="off" />
        </Field>
        <Field
          label={needBirthday ? "Date of birth" : "Date of birth (optional)"}
          hint={
            age !== null
              ? `${self ? "You'll" : "They'll"} be ${age} on ${formatDate(asOf)}.`
              : anyLimits
                ? "Needed for divisions with age limits."
                : undefined
          }
        >
          <Input type="date" name="dateOfBirth" required={needBirthday} value={dob} onChange={(e) => setDob(e.target.value)} />
        </Field>
      </section>

      {ageNow !== null && ageNow < COPPA_AGE && (
        <p className="rounded-lg border border-plum-200 bg-plum-50 px-4 py-3 text-sm text-plum-900">
          Because the contestant is under {COPPA_AGE}, the account holder must be their parent or legal guardian, and is
          giving the consents below on their behalf.
        </p>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-stone-700">Division</legend>
        {ageGroups.length > 0 && !noFit && (
          <DivisionRadios divisions={ageGroups} value={chosen} onChange={setPicked} age={age} disableUnfit />
        )}
        {placedByAge && chosenName && <p className="text-sm text-emerald-800">Placed in {chosenName} by age.</p>}
        {divisionHint && <p className="text-xs text-stone-500">{divisionHint}</p>}
      </fieldset>

      <OptionalEventChoices
        events={optionalEvents}
        divisionId={chosen}
        selected={eventIds}
        onToggle={(id, on) => setEventIds((list) => toggleId(list, id, on))}
      />

      {questions.length > 0 && (
        <section className="grid gap-4 border-t border-stone-100 pt-6">
          <h2 className="font-semibold text-stone-900">{self ? "About you" : "About the contestant"}</h2>
          <BioQuestionFields questions={questions} />
        </section>
      )}

      <section className="grid gap-5 border-t border-stone-100 pt-6">
        <h2 className="font-semibold text-stone-900">Consent</h2>

        {consent.waiverText && (
          <div className="grid gap-2">
            <h3 className="text-sm font-medium text-stone-700">Waiver</h3>
            <div
              tabIndex={0}
              aria-label="Waiver text"
              className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm text-stone-800"
            >
              {consent.waiverText}
            </div>
            <Outdated state={consent.waiver} />
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-stone-800">
              <input
                type="checkbox"
                name={FIELD.waiver}
                value="yes"
                required
                checked={waiver}
                onChange={(e) => setWaiver(e.target.checked)}
                className="h-5 w-5 flex-none rounded border-stone-300 accent-plum-700"
              />
              I have read and agree to the waiver
            </label>
          </div>
        )}

        <div className="grid gap-2">
          <h3 className="text-sm font-medium text-stone-700">Photo for judging{consent.photoNeeded ? "" : " (optional)"}</h3>
          <p className="text-sm text-stone-700">{PHOTO_JUDGING_TEXT}</p>
          <Outdated state={consent.photoJudging} />
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-stone-800">
            <input
              type="checkbox"
              name={FIELD.photoJudging}
              value="yes"
              required={consent.photoNeeded}
              checked={photoOk}
              onChange={(e) => setPhotoOk(e.target.checked)}
              className="h-5 w-5 flex-none rounded border-stone-300 accent-plum-700"
            />
            I agree to the photo being used for judging
          </label>
        </div>

        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium text-stone-700">Sharing the photo publicly</legend>
          <p className="text-sm text-stone-700">{PHOTO_PUBLICITY_TEXT}</p>
          <Outdated state={consent.photoPublicity} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Radio name={FIELD.photoPublicity} value="yes" checked={publicity === "yes"} onChange={() => setPublicity("yes")} required>
              Yes, it may be shared publicly
            </Radio>
            <Radio name={FIELD.photoPublicity} value="no" checked={publicity === "no"} onChange={() => setPublicity("no")} required>
              No, don't share it publicly
            </Radio>
          </div>
        </fieldset>

        <Field
          label="Type your full name to sign"
          hint={
            signatureRequired
              ? relation === PARENT_GUARDIAN
                ? "Your own name, as the parent or guardian."
                : undefined
              : "Only needed when you change an answer above."
          }
        >
          <Input name={FIELD.signedName} required={signatureRequired} maxLength={MAX_SIGNED_NAME} autoComplete="name" />
        </Field>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Saving…" disabled={!ageGroups.length || noFit || tooYoung}>
          {contestant.registeredAt ? "Save changes" : "Submit registration"}
        </SubmitButton>
        {photoMissing && <span className="text-sm text-amber-700">Upload a photo above before submitting.</span>}
      </div>
    </ActionForm>
  );
}
