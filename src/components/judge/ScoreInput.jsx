"use client";

// Tap-to-score input, ported from the old-scorecard prototype (src/components/scoring/ScoreInput.tsx).
// Judges tap a whole number, then a decimal; or type a score. Scales that don't suit buttons (such as
// 0 to 100) get a stepper instead. Every button is at least 48px so it's easy to hit on a tablet.

import { useState } from "react";
import {
  buildGrid,
  describeScale,
  EPSILON,
  formatScore,
  isValidScore,
  parseTyped,
  pickFraction,
  pickWhole,
  scaleDecimals,
  splitScore,
  stepDecimals,
  stepScore,
} from "@/lib/scales";

const BUTTON = "inline-flex h-12 min-w-12 items-center justify-center rounded-lg border px-3 text-lg font-medium tabular-nums transition-colors disabled:cursor-not-allowed";

export default function ScoreInput({ label, value, scale, onChange, disabled = false, id }) {
  const [text, setText] = useState(value == null ? "" : formatScore(value, scale));
  const [lastValue, setLastValue] = useState(value);

  // Show the new value in the text box when it changes from the buttons (or another device).
  if (value !== lastValue) {
    setLastValue(value);
    if (parseTyped(text) !== value) setText(value == null ? "" : formatScore(value, scale));
  }

  const grid = buildGrid(scale);
  const decimals = stepDecimals(scale.step);
  const { whole, fraction } = splitScore(value, scale);

  const typed = parseTyped(text);
  const typedError = typed !== null && !isValidScore(typed, scale);
  const outOfRange = value != null && !isValidScore(value, scale);

  return (
    <div className="grid gap-3" role="group" aria-label={`${label} score`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="min-w-20 text-center text-4xl font-bold tabular-nums text-stone-900" aria-live="polite">
          {value == null ? "–" : formatScore(value, scale)}
        </span>
        <span className="text-sm text-stone-500">Score {describeScale(scale)}</span>
        {value != null && !disabled && (
          <button
            type="button"
            className="ml-auto inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
            onClick={() => onChange(null)}
          >
            Clear
          </button>
        )}
      </div>

      {outOfRange && (
        <p className="text-sm text-red-700" role="alert">
          This score doesn't fit the current range ({describeScale(scale)}). Please score again.
        </p>
      )}

      {grid ? (
        <>
          <div className="flex flex-wrap gap-2">
            {grid.wholes.map((w) => (
              <button
                key={w}
                type="button"
                disabled={disabled}
                className={`${BUTTON} ${
                  whole === w
                    ? "border-plum-700 bg-plum-700 text-white"
                    : "border-stone-300 bg-white text-stone-800 hover:border-plum-400 hover:bg-plum-50 disabled:hover:border-stone-300 disabled:hover:bg-white"
                }`}
                aria-pressed={whole === w}
                aria-label={`${label}: ${w}`}
                onClick={() => onChange(pickWhole(value, w, scale))}
              >
                {w}
              </button>
            ))}
          </div>
          {grid.fractions.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {grid.fractions.map((f) => {
                const unavailable = whole == null || whole + f > scale.max + EPSILON;
                const selected = fraction === f && !unavailable;
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={disabled || unavailable}
                    className={`${BUTTON} ${
                      selected
                        ? "border-plum-400 bg-plum-100 text-plum-900"
                        : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-40 disabled:hover:bg-stone-50"
                    }`}
                    aria-pressed={selected}
                    aria-label={`${label}: plus ${f}`}
                    onClick={() => onChange(pickFraction(value, f, scale))}
                  >
                    {f.toFixed(decimals).slice(1)}
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled}
            className={`${BUTTON} w-12 border-stone-300 bg-white text-stone-800 hover:bg-stone-50`}
            aria-label={`Lower ${label} score`}
            onClick={() => onChange(stepScore(value, -1, scale))}
          >
            −
          </button>
          <button
            type="button"
            disabled={disabled}
            className={`${BUTTON} w-12 border-stone-300 bg-white text-stone-800 hover:bg-stone-50`}
            aria-label={`Raise ${label} score`}
            onClick={() => onChange(stepScore(value, 1, scale))}
          >
            +
          </button>
        </div>
      )}

      <label className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-stone-600">Or type a score</span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          className={`h-11 w-28 rounded-md border bg-white px-3 text-lg tabular-nums focus:outline-none focus:ring-2 ${
            typedError ? "border-red-400 focus:ring-red-200" : "border-stone-300 focus:border-plum-500 focus:ring-plum-200"
          }`}
          value={text}
          aria-invalid={typedError || undefined}
          onChange={(e) => {
            setText(e.target.value);
            const parsed = parseTyped(e.target.value);
            if (parsed === null || isValidScore(parsed, scale)) {
              const next = parsed === null ? null : Number(parsed.toFixed(scaleDecimals(scale)));
              setLastValue(next);
              onChange(next);
            }
          }}
        />
        {typedError && <span className="text-sm text-red-700">Enter {describeScale(scale)}.</span>}
      </label>
    </div>
  );
}
