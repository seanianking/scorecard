"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Notice } from "@/components/ui";

/**
 * "Edit assignment" disclosure for one judge on the Contestants & judges tab.
 *
 * judge      { name, allDivisions, allCategories, ageGroupIds, eventIds, submitted }
 * divisions  [{ id, name }] in setup order
 * events     [{ id, name, kind }] compulsory categories first, then optional events
 * status     the pageant's status (changes are refused once COMPLETE)
 *
 * Posts allDivisions / allCategories checkboxes and repeated ageGroupId / eventId fields to
 * setJudgeAssignment. Individual boxes are disabled (so not submitted) while "All" is ticked.
 */
export function JudgeAssignmentEditor({ action, judge, divisions, events, status }) {
  const [allDivisions, setAllDivisions] = useState(judge.allDivisions || divisions.length === 0);
  const [allCategories, setAllCategories] = useState(judge.allCategories);
  const [divisionIds, setDivisionIds] = useState(judge.ageGroupIds);
  const [eventIds, setEventIds] = useState(judge.eventIds);
  const toggle = (setList, id) => (e) =>
    setList((list) => (e.target.checked ? [...new Set([...list, id])] : list.filter((x) => x !== id)));

  const compulsory = events.filter((e) => e.kind !== "OPTIONAL");
  const optional = events.filter((e) => e.kind === "OPTIONAL");
  const who = judge.name || "this judge";

  let body;
  if (status === "COMPLETE") {
    body = <p className="text-sm text-stone-600">This pageant is complete, so assignments can no longer be changed.</p>;
  } else if (judge.submitted) {
    body = (
      <Notice tone="amber">
        {judge.name || "This judge"} has submitted their scores. Reopen their scores first if you need to change what
        they judge.
      </Notice>
    );
  } else {
    body = (
      <ActionForm action={action} className="grid gap-4" showSuccess>
        {status === "JUDGING" && (
          <Notice tone="amber">
            Judging has started. If you change this, {who}&rsquo;s tablet will ask them to refresh their sheet. Scores
            they&rsquo;ve entered for anything you take away are kept but stop counting in results, and count again
            if you give it back.
          </Notice>
        )}

        <fieldset className="grid gap-1">
          <legend className="text-sm font-medium text-stone-700">Divisions</legend>
          {divisions.length === 0 ? (
            <>
              <input type="hidden" name="allDivisions" value="on" />
              <p className="text-sm text-stone-500">This pageant has no divisions, so judges score every contestant.</p>
            </>
          ) : (
            <>
              <Checkbox
                name="allDivisions"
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
                    onChange={toggle(setDivisionIds, d.id)}
                    label={<span className={allDivisions ? "text-stone-400" : undefined}>{d.name}</span>}
                  />
                ))}
              </div>
              {!allDivisions && (
                <p className="text-xs text-stone-500">Contestants without a division are only scored by judges on All divisions.</p>
              )}
            </>
          )}
        </fieldset>

        <fieldset className="grid gap-1">
          <legend className="text-sm font-medium text-stone-700">Categories</legend>
          <Checkbox
            name="allCategories"
            checked={allCategories}
            onChange={(e) => setAllCategories(e.target.checked)}
            label={<span className="font-medium">All categories and optional events</span>}
          />
          {events.length === 0 ? (
            <p className="pl-6 text-sm text-stone-500">No categories have been set up yet.</p>
          ) : (
            <div className="grid gap-x-4 pl-6 sm:grid-cols-2">
              {[...compulsory, ...optional].map((e) => (
                <Checkbox
                  key={e.id}
                  name="eventId"
                  value={e.id}
                  disabled={allCategories}
                  checked={allCategories || eventIds.includes(e.id)}
                  onChange={toggle(setEventIds, e.id)}
                  label={
                    <span className={allCategories ? "text-stone-400" : undefined}>
                      {e.name}
                      {e.kind === "OPTIONAL" && <span className="ml-1.5 text-xs text-stone-500">(optional event)</span>}
                    </span>
                  }
                />
              ))}
            </div>
          )}
        </fieldset>

        <div>
          <SubmitButton variant="secondary" pendingText="Saving…">
            Save assignment
          </SubmitButton>
        </div>
      </ActionForm>
    );
  }

  return (
    <details className="group mt-2 rounded-lg border border-stone-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-plum-800 hover:bg-stone-50">
        <span aria-hidden className="transition-transform group-open:rotate-90">
          ›
        </span>
        Edit assignment
      </summary>
      <div className="border-t border-stone-200 p-3">{body}</div>
    </details>
  );
}
