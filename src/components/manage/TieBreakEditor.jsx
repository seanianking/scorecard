"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Select } from "@/components/ui";

const MAX_TIE_BREAKS = 10;

const smallButton =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

/**
 * The "How results are worked out" form on the Awards tab.
 *
 * action       updateTabulationSettings bound to the pageant
 * dropHighLow  current setting
 * events       [{ id, name, kind }] categories first, then optional events
 * selected     current tie-break ids in order (only ids that still exist)
 *
 * Posts dropHighLow (checkbox) and repeated tieBreakEventId fields in the chosen order.
 */
export default function TieBreakEditor({ action, dropHighLow, events, selected }) {
  const [ids, setIds] = useState(selected);
  const [pick, setPick] = useState("");
  const byId = new Map(events.map((e) => [e.id, e]));
  const remaining = events.filter((e) => !ids.includes(e.id));
  const compulsory = remaining.filter((e) => e.kind !== "OPTIONAL");
  const optional = remaining.filter((e) => e.kind === "OPTIONAL");
  const full = ids.length >= MAX_TIE_BREAKS;

  const move = (index, by) =>
    setIds((list) => {
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  const add = () => {
    if (!pick || ids.includes(pick) || full) return;
    setIds((list) => [...list, pick]);
    setPick("");
  };

  return (
    <ActionForm action={action} className="grid gap-5" showSuccess resetKey={ids.join(",")}>
      <div>
        <Checkbox
          name="dropHighLow"
          defaultChecked={dropHighLow}
          label={<span className="font-medium">Drop each contestant&rsquo;s highest and lowest score</span>}
        />
        <p className="pl-7 text-xs text-stone-500">
          For each score, when 3 or more judges scored it, the single highest and lowest are left out before averaging.
        </p>
      </div>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium text-stone-700">Tie-breaks</legend>
        <p className="text-sm text-stone-500">
          When two contestants have the same total, the one with the better result in the first category below places
          higher; if still level, the next, and so on. Anyone still level shares the place and is flagged for you to
          decide.
        </p>

        {ids.length === 0 ? (
          <p className="text-sm text-stone-500">No tie-breaks yet, so contestants with equal totals share the place.</p>
        ) : (
          <ol className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {ids.map((eid, i) => {
              const event = byId.get(eid);
              return (
                <li key={eid} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1">
                  <input type="hidden" name="tieBreakEventId" value={eid} />
                  <span className="text-sm text-stone-800">
                    <span className="mr-2 font-semibold text-plum-700">{i + 1}.</span>
                    {event?.name ?? "A deleted category"}
                    {event?.kind === "OPTIONAL" && <span className="ml-1.5 text-xs text-stone-500">(optional event)</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    <button type="button" className={smallButton} disabled={i === 0} onClick={() => move(i, -1)}>
                      <span aria-hidden="true">↑</span>
                      <span className="sr-only">Move {event?.name} up</span>
                    </button>
                    <button type="button" className={smallButton} disabled={i === ids.length - 1} onClick={() => move(i, 1)}>
                      <span aria-hidden="true">↓</span>
                      <span className="sr-only">Move {event?.name} down</span>
                    </button>
                    <button
                      type="button"
                      className={`${smallButton} text-red-700 hover:!bg-red-50 hover:!text-red-800`}
                      onClick={() => setIds((list) => list.filter((x) => x !== eid))}
                    >
                      Remove<span className="sr-only"> {event?.name}</span>
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {events.length === 0 ? (
          <p className="text-sm text-stone-500">Add categories first, then choose tie-breaks here.</p>
        ) : remaining.length > 0 && !full ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 flex-1 flex-col gap-1">
              <span className="sr-only">Category to add as a tie-break</span>
              <Select value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a category…</option>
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
            </label>
            <button
              type="button"
              onClick={add}
              disabled={!pick}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:cursor-not-allowed disabled:text-stone-400"
            >
              Add tie-break
            </button>
          </div>
        ) : null}
        {full && <p className="text-xs text-stone-500">That&rsquo;s the most tie-breaks you can set ({MAX_TIE_BREAKS}).</p>}
      </fieldset>

      <div>
        <SubmitButton pendingText="Saving…">Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
