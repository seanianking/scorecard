"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Select } from "@/components/ui";

const OVERALL = "OVERALL";
const CATEGORY = "CATEGORY";
const PLACES_MAX = 10;

const KIND_CHOICES = [
  { value: OVERALL, title: "Overall", text: "Highest total across the divisions you pick" },
  { value: CATEGORY, title: "Category", text: "Best result in one category or optional event" },
];

/**
 * The add/edit award form on the Awards tab.
 *
 * action     addAward or updateAward, bound
 * award      the award being edited ({ name, kind, eventId, allAgeGroups, ageGroupIds, places, exclusive }) or null
 * events     [{ id, name, kind }] categories first, then optional events
 * divisions  [{ id, name }] in setup order
 *
 * Posts name, kind, eventId (Category only), allAgeGroups, repeated ageGroupId, places and exclusive.
 * Division boxes are disabled (so not posted) while "All divisions" is ticked.
 */
export function AwardForm({ action, award = null, events, divisions, submitLabel = "Save award", resetOnSuccess = false }) {
  const [kind, setKind] = useState(award?.kind ?? OVERALL);
  const [allDivisions, setAllDivisions] = useState(award ? award.allAgeGroups || divisions.length === 0 : true);
  const [divisionIds, setDivisionIds] = useState(award?.ageGroupIds ?? []);
  const toggle = (id) => (e) =>
    setDivisionIds((list) => (e.target.checked ? [...new Set([...list, id])] : list.filter((x) => x !== id)));

  const compulsory = events.filter((e) => e.kind !== "OPTIONAL");
  const optional = events.filter((e) => e.kind === "OPTIONAL");

  return (
    <ActionForm
      action={action}
      className="grid gap-4"
      showSuccess
      resetOnSuccess={resetOnSuccess}
      onReset={() => {
        // form.reset() only restores the DOM; put the controlled state back to match.
        setKind(award?.kind ?? OVERALL);
        setAllDivisions(award ? award.allAgeGroups || divisions.length === 0 : true);
        setDivisionIds(award?.ageGroupIds ?? []);
      }}
    >
      <Field label="Award name" className="max-w-md">
        <Input name="name" required maxLength={80} defaultValue={award?.name} placeholder="e.g. High Point or Best Talent" />
      </Field>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-stone-700">What it&rsquo;s for</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {KIND_CHOICES.map((choice) => {
            const checked = kind === choice.value;
            return (
              <label
                key={choice.value}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-3 text-sm ${
                  checked ? "border-plum-500 bg-plum-50 ring-1 ring-plum-500" : "border-stone-300 bg-white hover:bg-stone-50"
                }`}
              >
                <input
                  type="radio"
                  name="kind"
                  value={choice.value}
                  checked={checked}
                  onChange={() => setKind(choice.value)}
                  className="mt-0.5 h-5 w-5 flex-none accent-plum-700"
                />
                <span>
                  <span className="block font-medium text-stone-900">{choice.title}</span>
                  <span className="block text-stone-600">{choice.text}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {kind === CATEGORY &&
        (events.length === 0 ? (
          <p className="text-sm text-amber-800">Add a category or optional event first, then pick it here.</p>
        ) : (
          <Field label="Category" className="max-w-md">
            <Select name="eventId" required defaultValue={award?.eventId ?? ""}>
              <option value="" disabled>
                Choose a category…
              </option>
              {compulsory.length > 0 && (
                <optgroup label="Categories">
                  {compulsory.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {optional.length > 0 && (
                <optgroup label="Optional events">
                  {optional.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>
        ))}

      <fieldset className="grid gap-1">
        <legend className="text-sm font-medium text-stone-700">Divisions</legend>
        {divisions.length === 0 ? (
          <>
            <input type="hidden" name="allAgeGroups" value="on" />
            <p className="text-sm text-stone-500">This pageant has no divisions, so every contestant can win this.</p>
          </>
        ) : (
          <>
            <Checkbox
              name="allAgeGroups"
              checked={allDivisions}
              onChange={(e) => setAllDivisions(e.target.checked)}
              label={<span className="font-medium">All divisions</span>}
            />
            <div className="grid gap-x-4 pl-6 sm:grid-cols-2">
              {divisions.map((d) => (
                <Checkbox
                  key={d.id}
                  name="ageGroupId"
                  value={d.id}
                  disabled={allDivisions}
                  checked={allDivisions || divisionIds.includes(d.id)}
                  onChange={toggle(d.id)}
                  label={<span className={allDivisions ? "text-stone-400" : undefined}>{d.name}</span>}
                />
              ))}
            </div>
            {!allDivisions && (
              <p className="text-xs text-stone-500">Contestants without a division can only win awards for All divisions.</p>
            )}
          </>
        )}
      </fieldset>

      <Field
        label="Places"
        hint="How many places to announce. 1 is the winner only. A tie can add extra names."
        className="w-40"
      >
        <Input
          name="places"
          type="number"
          inputMode="numeric"
          required
          min={1}
          max={PLACES_MAX}
          step={1}
          defaultValue={award?.places ?? 1}
        />
      </Field>

      <Checkbox
        name="exclusive"
        defaultChecked={award?.exclusive ?? false}
        label="Skip contestants who already placed in an award above this one"
      />

      <div>
        <SubmitButton pendingText="Saving…" variant={award ? "secondary" : "primary"}>
          {submitLabel}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** "Edit" disclosure around the award form, like the judge assignment editor. */
export function AwardEditor(props) {
  return (
    <details className="group mt-2 rounded-lg border border-stone-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-plum-800 hover:bg-stone-50">
        <span aria-hidden className="transition-transform group-open:rotate-90">
          ›
        </span>
        Edit
      </summary>
      <div className="border-t border-stone-200 p-3">
        <AwardForm {...props} />
      </div>
    </details>
  );
}
