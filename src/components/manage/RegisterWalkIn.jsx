"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import PhotoUploader from "@/components/PhotoUploader";
import { Field, Input } from "@/components/ui";
import { removeContestantPhoto, uploadContestantPhoto } from "@/app/actions/photos";
import { ageOn, fitsAgeGroup, formatDate, parseDateInput } from "@/lib/age";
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
 * after the page refreshes.
 */
export default function RegisterWalkIn({ pageantId, action, divisions, questions, optionalEvents, asOf, registered }) {
  const [state, formAction, pending] = useActionState(action, null);
  const [, startTransition] = useTransition();
  const [divisionId, setDivisionId] = useState("");
  const [dob, setDob] = useState("");
  const [eventIds, setEventIds] = useState([]);
  const [formKey, setFormKey] = useState(0);
  const [dismissed, setDismissed] = useState(null);

  useEffect(() => {
    if (!state?.ok) return;
    setDob("");
    setEventIds([]);
    setFormKey((k) => k + 1); // remounts the uncontrolled inputs (name, bio answers) empty
  }, [state]);

  const dobDate = parseDateInput(dob);
  const age = dobDate ? ageOn(dobDate, asOf) : null;
  // A division the entered age doesn't fit can't stay chosen.
  const picked = divisions.find((d) => d.id === divisionId);
  const chosen = picked && (age === null || fitsAgeGroup(picked, age)) ? divisionId : "";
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
          <DivisionRadios divisions={divisions} value={chosen} onChange={setDivisionId} age={age} disableUnfit />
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
