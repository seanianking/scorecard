"use client";

// Edits a short list of labels, such as a category's required checklist or its canned comments.
// Like the prototype's TextListEditor: rows can be added, removed and reordered, and blank rows are
// dropped. The whole list is saved at once; each row keeps its id so renaming an item doesn't lose
// what judges have already ticked.

import { useEffect, useId, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";

let rowCounter = 0;
const toRows = (items) => items.map((item) => ({ key: `r${rowCounter++}`, id: item.id, value: item.label }));
const signature = (items) => JSON.stringify(items.map((i) => [i.id, i.label]));

const ICON_BUTTON =
  "inline-flex h-11 w-11 flex-none items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 disabled:hover:bg-transparent";

export default function ListEditor({ action, items, label, hint, addLabel, placeholder, maxLength = 200, maxItems = 50 }) {
  const [rows, setRows] = useState(() => toRows(items));
  const [focusKey, setFocusKey] = useState(null);
  const savedSignature = useRef(signature(items));
  const headingId = useId();

  // After a save the server sends the list back with ids for new rows. Only reset when the saved list
  // actually changed, so saving another form on the page doesn't wipe edits in progress here.
  useEffect(() => {
    const next = signature(items);
    if (next !== savedSignature.current) {
      savedSignature.current = next;
      setRows(toRows(items));
    }
  }, [items]);

  const dirty =
    JSON.stringify(rows.filter((r) => r.value.trim()).map((r) => [r.id ?? null, r.value.trim()])) !==
    JSON.stringify(items.map((i) => [i.id, i.label]));

  const update = (key, value) => setRows((list) => list.map((r) => (r.key === key ? { ...r, value } : r)));
  const remove = (key) => setRows((list) => list.filter((r) => r.key !== key));
  const move = (index, delta) =>
    setRows((list) => {
      const next = [...list];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });
  const add = () => {
    const row = { key: `r${rowCounter++}`, id: null, value: "" };
    setFocusKey(row.key);
    setRows((list) => [...list, row]);
  };

  return (
    <ActionForm action={action} className="grid gap-2" showSuccess>
      <div id={headingId}>
        <span className="font-semibold text-stone-800">{label}</span>
        {hint && <p className="text-sm text-stone-500">{hint}</p>}
      </div>
      {rows.length === 0 && <p className="text-sm text-stone-400">None yet.</p>}
      <ul className="grid gap-2" aria-labelledby={headingId}>
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-center gap-1">
            <input type="hidden" name="itemId" value={row.id ?? ""} />
            <input
              name="itemLabel"
              value={row.value}
              maxLength={maxLength}
              placeholder={placeholder}
              aria-label={`${label} ${index + 1}`}
              autoFocus={row.key === focusKey}
              onChange={(e) => update(row.key, e.target.value)}
              className="min-h-11 min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-plum-500 focus:outline-none focus:ring-2 focus:ring-plum-200"
            />
            <button type="button" className={ICON_BUTTON} aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
              ↑
            </button>
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label="Move down"
              disabled={index === rows.length - 1}
              onClick={() => move(index, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={`${ICON_BUTTON} hover:!bg-red-50 hover:!text-red-700`}
              aria-label={`Remove "${row.value || "blank item"}"`}
              onClick={() => remove(row.key)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={add}
          disabled={rows.length >= maxItems}
          className="inline-flex min-h-11 items-center rounded-md border border-dashed border-stone-300 px-3.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
        >
          + {addLabel}
        </button>
        <SubmitButton variant="secondary" disabled={!dirty}>
          Save {label.toLowerCase()}
        </SubmitButton>
        {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
      </div>
    </ActionForm>
  );
}
