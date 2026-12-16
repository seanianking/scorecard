"use client";

// Editors for the Categories page: the default score range, add forms, and each category's card.

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Checkbox, Field, Input, Textarea } from "@/components/ui";
import { ItemControls } from "@/components/manage/SetupEditors";
import { roundTo, shortScale } from "@/lib/scales";

const NUMBER_PROPS = { type: "number", min: 0, step: "any", inputMode: "decimal", required: true };

function ScaleInputs({ scale }) {
  return (
    <>
      <Field label="Min" className="w-24">
        <Input name="minScore" {...NUMBER_PROPS} defaultValue={scale?.min} />
      </Field>
      <Field label="Max" className="w-24">
        <Input name="maxScore" {...NUMBER_PROPS} defaultValue={scale?.max} />
      </Field>
      <Field label="Step" className="w-24">
        <Input name="step" {...NUMBER_PROPS} defaultValue={scale?.step} />
      </Field>
    </>
  );
}

// ---------- Default score range ----------

export function DefaultScaleForm({ scale, save, apply, categoryCount }) {
  return (
    <div className="grid gap-4">
      <ActionForm action={save} className="flex flex-wrap items-end gap-3" showSuccess>
        <ScaleInputs scale={scale} />
        <SubmitButton variant="secondary">Save</SubmitButton>
      </ActionForm>
      <ActionForm
        action={apply}
        confirm={`Use ${shortScale(scale)} for every score in every category and optional event?`}
        className="flex flex-wrap items-center gap-3"
        showSuccess
      >
        <SubmitButton variant="secondary" disabled={categoryCount === 0}>
          Apply to all categories
        </SubmitButton>
        <span className="text-sm text-stone-500">
          Sets every category and optional event to the saved range ({shortScale(scale)}). Scores already entered must
          fit the range.
        </span>
      </ActionForm>
    </div>
  );
}

// ---------- Adding ----------

export function AddCategory({ action, compulsory }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <Field label={compulsory ? "New category" : "New optional event"} className="min-w-48 flex-1">
        <Input name="name" required maxLength={120} placeholder={compulsory ? "e.g. Casual Wear" : "e.g. Talent"} />
      </Field>
      {compulsory && (
        <Field label="Weight (%)" className="w-28">
          <Input name="weight" type="number" min={0} max={100} step="any" inputMode="decimal" defaultValue={0} required />
        </Field>
      )}
      <SubmitButton>{compulsory ? "Add category" : "Add optional event"}</SubmitButton>
    </ActionForm>
  );
}

// ---------- One category ----------

// Open state lives here so a save (which re-renders the page) doesn't snap the card shut.
export function CategoryCard({ title, summary, defaultOpen = false, flagged = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group min-w-0 rounded-xl border border-stone-200 bg-white shadow-sm"
    >
      <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="text-stone-400 transition-transform group-open:rotate-90">
          ▸
        </span>
        <span className="font-semibold text-stone-900">{title}</span>
        <span className="text-sm text-stone-500">{summary}</span>
        {flagged && <Badge tone="amber">Needs attention</Badge>}
      </summary>
      <div className="grid gap-6 border-t border-stone-100 px-5 py-4">{children}</div>
    </details>
  );
}

export function CategoryDetailsForm({ event, divisions, update }) {
  const [all, setAll] = useState(event.allAgeGroups);
  const compulsory = event.kind === "COMPULSORY";
  return (
    <ActionForm action={update} className="grid gap-4" showSuccess>
      <div className={`grid gap-3 ${compulsory ? "sm:grid-cols-[1fr_10rem]" : ""}`}>
        <Field label="Name">
          <Input name="name" required maxLength={120} defaultValue={event.name} />
        </Field>
        {compulsory && (
          <Field label="Weight (%)" hint="Its share of the overall total.">
            <Input
              name="weight"
              type="number"
              min={0}
              max={100}
              step="any"
              inputMode="decimal"
              required
              defaultValue={roundTo(event.weight, 2)}
            />
          </Field>
        )}
      </div>
      <Field label="Description (shown to judges)">
        <Textarea name="description" rows={2} maxLength={1000} defaultValue={event.description} />
      </Field>
      <fieldset className="grid gap-1">
        <legend className="text-sm font-medium text-stone-700">Divisions</legend>
        <Checkbox name="allAgeGroups" label="All divisions" checked={all} onChange={(e) => setAll(e.target.checked)} />
        {/* Ticked divisions are still sent with "All divisions" on, so unticking it brings them back. */}
        <div className={all ? "hidden" : "flex flex-wrap gap-x-6 pl-2"}>
          {divisions.length === 0 ? (
            <p className="py-2 text-sm text-stone-500">Add divisions on the Divisions tab first.</p>
          ) : (
            divisions.map((d) => (
              <Checkbox
                key={d.id}
                name="ageGroupId"
                value={d.id}
                label={d.name}
                defaultChecked={event.ageGroupIds.includes(d.id)}
              />
            ))
          )}
        </div>
        {!compulsory && (
          <p className="text-xs text-stone-500">Contestants in these divisions can enter it when they register.</p>
        )}
      </fieldset>
      <div>
        <SubmitButton variant="secondary">{compulsory ? "Save category" : "Save optional event"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CriterionRow({ criterion, showWeight, scoreCount, update, controls }) {
  const scale = { min: criterion.minScore, max: criterion.maxScore, step: criterion.step };
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 py-4">
      <ActionForm action={update} className="grid min-w-0 flex-1 gap-3" showSuccess>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={showWeight ? "Sub-score" : "Score name"} className="min-w-40 flex-1">
            <Input name="name" required maxLength={120} defaultValue={criterion.name} />
          </Field>
          <ScaleInputs scale={scale} />
          {showWeight ? (
            <Field label="Weight" className="w-24">
              <Input
                name="weight"
                type="number"
                min={0.1}
                max={100}
                step="any"
                inputMode="decimal"
                required
                defaultValue={criterion.weight}
              />
            </Field>
          ) : (
            <input type="hidden" name="weight" value={criterion.weight} />
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Guidance for judges (optional)" className="min-w-48 flex-1">
            <Input name="description" maxLength={1000} defaultValue={criterion.description} />
          </Field>
          <SubmitButton variant="secondary">Save</SubmitButton>
        </div>
        {scoreCount > 0 && (
          <p className="text-xs text-stone-500">
            {scoreCount} score{scoreCount === 1 ? "" : "s"} entered. A new range has to include them.
          </p>
        )}
      </ActionForm>
      {controls && <ItemControls {...controls} />}
    </div>
  );
}

export function AddCriterion({ action }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <Field label="New sub-score" className="min-w-48 flex-1">
        <Input name="name" required maxLength={120} placeholder="e.g. Poise" />
      </Field>
      <SubmitButton variant="secondary">Add sub-score</SubmitButton>
    </ActionForm>
  );
}
