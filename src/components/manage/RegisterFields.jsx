"use client";

// Form pieces shared by contestant self-registration and the director's Register tab.

import { Checkbox, Field, Input, Textarea } from "@/components/ui";
import { fitsAgeGroup, formatAgeRange, hasAgeLimits } from "@/lib/age";
import { appliesToDivision } from "@/lib/sheet";

/**
 * Division radio cards. `divisions` are { id, name, minAge, maxAge }. When `age` is known and
 * `disableUnfit` is set, divisions the contestant's age doesn't fit are shown but can't be chosen.
 */
export function DivisionRadios({ divisions, value, onChange, age = null, disableUnfit = false, name = "ageGroupId" }) {
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {divisions.map((d) => {
        const range = formatAgeRange(d);
        const unfit = disableUnfit && age !== null && !fitsAgeGroup(d, age);
        const checked = value === d.id;
        return (
          <label
            key={d.id}
            className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
              unfit
                ? "cursor-not-allowed border-stone-200 bg-stone-50 text-stone-400"
                : checked
                  ? "cursor-pointer border-plum-500 bg-plum-50 text-stone-900"
                  : "cursor-pointer border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={d.id}
              required
              checked={checked}
              disabled={unfit}
              onChange={() => onChange(d.id)}
              className="h-5 w-5 flex-none accent-plum-700"
            />
            <span className="min-w-0">
              <span className="block font-medium">{d.name}</span>
              {(range || unfit) && (
                <span className="block text-xs text-stone-500">
                  {[range, unfit ? `doesn't fit age ${age}` : ""].filter(Boolean).join(" · ")}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** True when the date of birth is needed for this division (it has age limits). */
export function birthdayNeeded(divisions, divisionId) {
  return hasAgeLimits(divisions.find((d) => d.id === divisionId));
}

/**
 * "Additional events": checkboxes for the optional events offered in the chosen division.
 * `events` are { id, name, description, allAgeGroups, ageGroupIds }. Only the events shown are
 * submitted (as repeated `eventId` fields), so ticks for events of another division drop out.
 */
export function OptionalEventChoices({ events, divisionId, selected, onToggle, emptyHint }) {
  if (!events.length) return null;
  const offered = divisionId ? events.filter((e) => appliesToDivision(e, divisionId)) : [];
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium text-stone-700">Additional events</legend>
      <p className="text-xs text-stone-500">
        Optional events are ranked on their own and don't count toward the overall total.
      </p>
      {!divisionId ? (
        <p className="text-sm text-stone-500">{emptyHint ?? "Choose a division to see the events offered in it."}</p>
      ) : offered.length ? (
        <div className="grid gap-x-4 sm:grid-cols-2">
          {offered.map((e) => (
            <Checkbox
              key={e.id}
              name="eventId"
              value={e.id}
              checked={selected.includes(e.id)}
              onChange={(ev) => onToggle(e.id, ev.target.checked)}
              label={
                <span>
                  {e.name}
                  {e.description && <span className="block text-xs text-stone-500">{e.description}</span>}
                </span>
              }
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-stone-500">No additional events are offered in this division.</p>
      )}
    </fieldset>
  );
}

/** Toggle helper for OptionalEventChoices state. */
export function toggleId(list, id, on) {
  return on ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id);
}

/**
 * Inputs for the pageant's bio questions. `questions` are { id, prompt, type, required, answer }.
 * With `enforceRequired` off (staff), required questions can be left blank.
 */
export function BioQuestionFields({ questions, enforceRequired = true }) {
  return questions.map((q) => {
    const required = enforceRequired && q.required;
    const label = `${q.prompt}${q.required ? "" : " (optional)"}`;
    return (
      <Field key={q.id} label={label}>
        {q.type === "LONG_TEXT" ? (
          <Textarea name={`q_${q.id}`} required={required} maxLength={5000} rows={5} defaultValue={q.answer ?? ""} />
        ) : (
          <Input name={`q_${q.id}`} required={required} maxLength={300} defaultValue={q.answer ?? ""} />
        )}
      </Field>
    );
  });
}
