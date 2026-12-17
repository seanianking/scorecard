"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import PhotoUploader from "@/components/PhotoUploader";
import { Checkbox, Field, Input } from "@/components/ui";
import { removeContestantPhoto, uploadContestantPhoto } from "@/app/actions/photos";
import { ageOn, fitsAgeGroup, formatDate, parseDateInput, placeInDivision } from "@/lib/age";
import { WAIVER_HASH_FIELD, consentHash, needsGuardian, signingAge } from "@/lib/consent";
import { PAPER_FIELDS } from "@/lib/consent-display";
import {
  BioQuestionFields,
  birthdayNeeded,
  DivisionRadios,
  OptionalEventChoices,
  toggleId,
} from "@/components/manage/RegisterFields";

/**
 * The director's walk-in registration form. After each registration the form clears (keeping the
 * division, which is handy when registering a line of contestants) and offers a photo upload for
 * the person just registered.
 *
 * `registered` maps contestant id -> { name, number, photoUrl } so the photo card stays current
 * after the page refreshes. `waiverText` is the pageant's waiver ("" = none).
 *
 * Entering a date of birth places the contestant in the division their age fits (ROADMAP item 12),
 * unless the director picked one by hand that still fits.
 */
export default function RegisterWalkIn({ pageantId, action, divisions, questions, optionalEvents, asOf, today, registered, waiverText = "" }) {
  const [state, formAction, pending] = useActionState(action, null);
  const [, startTransition] = useTransition();
  const [divisionId, setDivisionId] = useState("");
  const [pickedByHand, setPickedByHand] = useState(false);
  const [publicity, setPublicity] = useState("");
  const [dob, setDob] = useState("");
  const [eventIds, setEventIds] = useState([]);
  const [formKey, setFormKey] = useState(0);
  const [dismissed, setDismissed] = useState(null);

  useEffect(() => {
    if (!state?.ok) return;
    setDob("");
    setEventIds([]);
    setPublicity("");
    setFormKey((k) => k + 1); // remounts the uncontrolled inputs (name, bio answers) empty
  }, [state]);

  const dobDate = parseDateInput(dob);
  const age = dobDate ? ageOn(dobDate, asOf) : null;
  // A division picked by hand stays chosen while the age fits it; otherwise the age places them.
  const picked = divisions.find((d) => d.id === divisionId);
  const pickedFits = picked && (age === null || fitsAgeGroup(picked, age));
  const suggested = age !== null ? placeInDivision(divisions, age).suggested : null;
  const autoPlaced = !(pickedByHand && pickedFits) && Boolean(suggested);
  const chosen = autoPlaced ? suggested : pickedFits ? divisionId : "";
  const placedName = autoPlaced ? divisions.find((d) => d.id === suggested)?.name : null;
  // Who may sign depends on age today (the division uses the event date).
  const guardianRequired = needsGuardian(dobDate ? signingAge(dobDate, today) : null);
  const needBirthday = birthdayNeeded(divisions, chosen);
  const hasRequiredQuestions = questions.some((q) => q.required);

  const justAdded = state?.ok && state.contestantId !== dismissed ? registered[state.contestantId] : null;

  function onSubmit(e) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <div className="grid gap-6">
      {justAdded && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p role="status" className="font-medium text-emerald-900">
              {state.message} Add a photo now so judges can recognize them, or later from their contestant page.
            </p>
            <button
              type="button"
              onClick={() => setDismissed(state.contestantId)}
              className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
            >
              Done
            </button>
          </div>
          <div className="mt-3">
            <PhotoUploader
              key={state.contestantId}
              uploadAction={uploadContestantPhoto.bind(null, pageantId, state.contestantId)}
              removeAction={removeContestantPhoto.bind(null, pageantId, state.contestantId)}
              url={justAdded.photoUrl}
              name={justAdded.name}
              hint="Take a photo on this tablet or choose one. JPEG, PNG or WebP, up to 10 MB."
            />
          </div>
          <Link
            href={`/manage/${pageantId}/contestants/${state.contestantId}`}
            className="mt-2 inline-flex min-h-11 items-center text-sm text-plum-700 hover:underline"
          >
            Open #{justAdded.number} {justAdded.name}
          </Link>
        </div>
      )}

      <form key={formKey} onSubmit={onSubmit} className="grid gap-6">
        {waiverText && <input type="hidden" name={WAIVER_HASH_FIELD} value={consentHash(waiverText)} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2">
            <Input name="displayName" required maxLength={100} autoComplete="off" placeholder="Contestant's name" />
          </Field>
          <Field
            label={needBirthday ? "Date of birth" : "Date of birth (optional)"}
            hint={
              age !== null
                ? `They'll be ${age} on ${formatDate(asOf)}.`
                : needBirthday
                  ? "This division has age limits, so a date of birth is needed."
                  : "Only needed for divisions with age limits."
            }
          >
            <Input type="date" name="dateOfBirth" required={needBirthday} value={dob} onChange={(e) => setDob(e.target.value)} />
          </Field>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-stone-700">Division</legend>
          <DivisionRadios
            divisions={divisions}
            value={chosen}
            onChange={(id) => {
              setDivisionId(id);
              setPickedByHand(true);
            }}
            age={age}
            disableUnfit
          />
          {placedName && (
            <p role="status" className="text-sm text-emerald-800">
              Placed in {placedName} by age. Choose another division if that&rsquo;s not right.
            </p>
          )}
        </fieldset>

        <Field
          label={guardianRequired ? "Parent or guardian name" : "Parent or guardian name (optional)"}
          hint={
            guardianRequired
              ? age === null
                ? "Needed unless a date of birth shows the contestant is 18 or over."
                : "The contestant is under 18, so a parent or guardian registers them."
              : "The contestant is an adult, so this can be left blank."
          }
        >
          <Input name="guardianName" required={guardianRequired} maxLength={100} autoComplete="off" />
        </Field>

        <fieldset className="grid gap-1 rounded-lg border border-stone-200 p-4">
          <legend className="px-1 text-sm font-medium text-stone-700">Paper forms collected</legend>
          <p className="text-xs text-stone-500">
            Tick only what was signed on paper today. Keep the paper forms; this records that you have them.
          </p>
          {waiverText && (
            <div>
              <Checkbox name={PAPER_FIELDS.WAIVER} value="yes" label="Waiver signed on paper" />
              <details className="ml-8 text-xs text-stone-500">
                <summary className="inline-flex min-h-11 cursor-pointer items-center">Show the waiver wording</summary>
                <p className="whitespace-pre-wrap pb-2">{waiverText}</p>
              </details>
            </div>
          )}
          <Checkbox
            name={PAPER_FIELDS.PHOTO_JUDGING}
            value="yes"
            label="Agreed on paper to a photo for judging (seen only by the director and judges)"
          />
          <div role="radiogroup" aria-label="Photo shared publicly" className="mt-1 grid gap-1">
            <span className="text-sm text-stone-700">Photo, name and placings shared publicly?</span>
            <div className="flex flex-wrap gap-x-5">
              {[
                ["yes", "Yes"],
                ["no", "No"],
                ["", "Not asked"],
              ].map(([value, label]) => (
                <label key={value || "unasked"} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-stone-700">
                  <input
                    type="radio"
                    name={PAPER_FIELDS.PHOTO_PUBLICITY}
                    value={value}
                    checked={publicity === value}
                    onChange={() => setPublicity(value)}
                    className="h-5 w-5 accent-plum-700"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <OptionalEventChoices
          events={optionalEvents}
          divisionId={chosen}
          selected={eventIds}
          onToggle={(id, on) => setEventIds((list) => toggleId(list, id, on))}
        />

        {questions.length > 0 && (
          <section className="grid gap-4 border-t border-stone-100 pt-6">
            <div>
              <h3 className="font-semibold text-stone-900">Bio</h3>
              {hasRequiredQuestions && (
                <p className="mt-0.5 text-sm text-stone-500">
                  You can leave any of these blank here, even the ones contestants must answer when they register
                  themselves.
                </p>
              )}
            </div>
            <BioQuestionFields questions={questions} enforceRequired={false} />
          </section>
        )}

        {state?.error && (
          <p role="alert" className="text-sm text-red-700">
            {state.error}
          </p>
        )}
        <div>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:cursor-not-allowed disabled:bg-plum-400"
          >
            {pending ? "Registering…" : "Register contestant"}
          </button>
        </div>
      </form>
    </div>
  );
}
