"use client";

// One category on a judge's score sheet: score(s), the required checklist, quick comments and the
// comment box. Ported from the prototype's CategoryScoreSection, keeping this app's quick-comment
// dropdown (each pick is appended to the comment on its own line).
//
// `section` is { scores: { [criterionId]: number | null }, ticks: string[], comment: string }.
// Every change calls onChange with the whole new section; the sheet saves it.

import { useRef, useState } from "react";
import ScoreInput from "@/components/judge/ScoreInput";
import { appendComment, FEEDBACK_MAX_LENGTH, hasComment } from "@/lib/quick-comments";
import { scaleOf } from "@/lib/scales";

export default function CategorySection({ event, section, onChange, generalComments = [], disabled = false, problem }) {
  const [quickError, setQuickError] = useState(null);
  const commentRef = useRef(null);
  const single = event.criteria.length === 1;
  const commentId = `comment-${event.id}`;

  const update = (patch) => onChange({ ...section, ...patch });

  function onQuickAdd(e) {
    const id = e.target.value;
    e.target.value = ""; // reset so the next pick (even the same one) triggers again
    const text = [...event.comments, ...generalComments].find((c) => c.id === id)?.text;
    if (!text) return;
    const next = appendComment(section.comment, text);
    if (next === null) {
      setQuickError(`That would make this comment longer than ${FEEDBACK_MAX_LENGTH} characters.`);
      return;
    }
    setQuickError(null);
    update({ comment: next });
    // Keep the end of the comment in view so the judge sees what was added.
    requestAnimationFrame(() => {
      const el = commentRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  const toggleTick = (itemId, checked) => {
    const others = section.ticks.filter((t) => t !== itemId);
    update({ ticks: checked ? [...others, itemId] : others });
  };

  const option = (c) => (
    <option key={c.id} value={c.id}>
      {hasComment(section.comment, c.text) ? "✓ " : ""}
      {c.text}
    </option>
  );

  return (
    <section className="grid gap-5 border-t border-stone-200 py-6 first:border-t-0 first:pt-2" aria-labelledby={`cat-${event.id}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 id={`cat-${event.id}`} className="text-lg font-bold text-stone-900 underline decoration-stone-300 underline-offset-4">
          {event.name}:
        </h3>
        {event.kind === "COMPULSORY" ? (
          <span className="rounded-full border border-stone-300 px-2.5 py-0.5 text-xs font-medium text-stone-600">
            {event.weight}% of total
          </span>
        ) : (
          <span className="rounded-full bg-plum-100 px-2.5 py-0.5 text-xs font-medium text-plum-800">Optional event</span>
        )}
      </div>
      {event.description && <p className="-mt-3 text-sm text-stone-500">{event.description}</p>}

      {problem && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {problem}
        </p>
      )}

      {event.criteria.length === 0 && (
        <p className="text-sm text-stone-500">The director hasn't added a score to this category yet.</p>
      )}
      {event.criteria.map((c) => (
        <div key={c.id} className={single ? "" : "grid gap-2 rounded-lg border border-stone-200 p-4"}>
          {!single && (
            <div>
              <span className="font-semibold text-stone-800">{c.name}</span>
              {c.weight !== 1 && <span className="ml-2 text-xs text-stone-500">weight ×{c.weight}</span>}
              {c.description && <p className="text-sm text-stone-500">{c.description}</p>}
            </div>
          )}
          <ScoreInput
            label={single ? event.name : `${event.name}, ${c.name}`}
            value={section.scores[c.id] ?? null}
            scale={scaleOf(c)}
            disabled={disabled}
            onChange={(value) => update({ scores: { ...section.scores, [c.id]: value } })}
          />
        </div>
      ))}

      {event.checklist.length > 0 && (
        <div>
          <span className="font-semibold text-stone-900">REQUIRED:</span>
          <div className="mt-1 flex flex-wrap gap-x-6">
            {event.checklist.map((item) => (
              <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  className="h-5 w-5 flex-none accent-plum-700"
                  checked={section.ticks.includes(item.id)}
                  disabled={disabled}
                  onChange={(e) => toggleTick(item.id, e.target.checked)}
                />
                <span className="font-semibold text-stone-800">{item.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor={commentId} className="font-semibold text-stone-900">
            Comments:
          </label>
          {(event.comments.length > 0 || generalComments.length > 0) && !disabled && (
            <select
              aria-label={`Quick add a comment for ${event.name}`}
              defaultValue=""
              onChange={onQuickAdd}
              className="min-h-11 w-full max-w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-plum-500 focus:outline-none focus:ring-2 focus:ring-plum-200 sm:w-auto sm:min-w-72"
            >
              <option value="">+ Quick add a comment…</option>
              {event.comments.length > 0 &&
                (generalComments.length > 0 ? <optgroup label={event.name}>{event.comments.map(option)}</optgroup> : event.comments.map(option))}
              {generalComments.length > 0 &&
                (event.comments.length > 0 ? <optgroup label="General">{generalComments.map(option)}</optgroup> : generalComments.map(option))}
            </select>
          )}
        </div>
        <textarea
          id={commentId}
          ref={commentRef}
          rows={4}
          maxLength={FEEDBACK_MAX_LENGTH}
          disabled={disabled}
          value={section.comment}
          onChange={(e) => update({ comment: e.target.value })}
          placeholder="Pick quick comments above or write your own. Contestants see this (without your name) when results are published."
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 focus:border-plum-500 focus:outline-none focus:ring-2 focus:ring-plum-200 disabled:bg-stone-50"
        />
        <div className="flex justify-between gap-3 text-xs">
          <span role="alert" className="text-red-700">
            {quickError}
          </span>
          <span className="tabular-nums text-stone-400">
            {section.comment.length} / {FEEDBACK_MAX_LENGTH}
          </span>
        </div>
      </div>
    </section>
  );
}
