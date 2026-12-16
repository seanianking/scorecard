"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";
import { ageOn, fitsAgeGroup, formatDate, hasAgeLimits, parseDateInput } from "@/lib/age";
import {
  BioQuestionFields,
  birthdayNeeded,
  DivisionRadios,
  OptionalEventChoices,
  toggleId,
} from "@/components/manage/RegisterFields";

// Date of birth is required only when the chosen division has age limits; divisions without limits
// take anyone. Divisions are filtered to the ones the contestant's age fits (no limits = always shown).
export default function RegistrationForm({ action, contestant, ageGroups, questions, optionalEvents, asOf, photoMissing }) {
  const [dob, setDob] = useState(contestant.dateOfBirthInput);
  const [groupId, setGroupId] = useState(contestant.ageGroupId ?? "");
  const [eventIds, setEventIds] = useState(contestant.eventIds ?? []);

  const dobDate = parseDateInput(dob);
  const age = dobDate ? ageOn(dobDate, asOf) : null;
  const eligible = ageGroups.filter((g) => fitsAgeGroup(g, age));
  const chosen = eligible.some((g) => g.id === groupId) ? groupId : "";
  const anyLimits = ageGroups.some(hasAgeLimits);
  const needBirthday = birthdayNeeded(ageGroups, chosen);

  let divisionHint;
  if (!ageGroups.length) divisionHint = "The director hasn't set up divisions yet. Check back soon.";
  else if (!eligible.length) {
    divisionHint =
      age === null
        ? "Enter your date of birth to see which divisions you qualify for."
        : "No division fits your age. Contact the director.";
  } else if (age === null && anyLimits) {
    divisionHint = "Some divisions have age limits. Enter your date of birth to see them.";
  }

  return (
    <ActionForm action={action} className="grid gap-6" resetKey={photoMissing}>
      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Name as it should appear" className="sm:col-span-2">
          <Input name="displayName" required maxLength={100} defaultValue={contestant.displayName} />
        </Field>
        <Field
          label={anyLimits ? "Date of birth" : "Date of birth (optional)"}
          hint={
            age !== null
              ? `You'll be ${age} on ${formatDate(asOf)}.`
              : anyLimits
                ? "Needed for divisions with age limits."
                : undefined
          }
        >
          <Input type="date" name="dateOfBirth" required={needBirthday} value={dob} onChange={(e) => setDob(e.target.value)} />
        </Field>
      </section>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-stone-700">Division</legend>
        {eligible.length > 0 && <DivisionRadios divisions={eligible} value={chosen} onChange={setGroupId} />}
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
          <h2 className="font-semibold text-stone-900">About you</h2>
          <BioQuestionFields questions={questions} />
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Saving…" disabled={!eligible.length}>
          {contestant.registeredAt ? "Save changes" : "Submit registration"}
        </SubmitButton>
        {photoMissing && <span className="text-sm text-amber-700">Upload your photo above before submitting.</span>}
      </div>
    </ActionForm>
  );
}
