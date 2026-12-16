// Score ranges ("scales"): a min, a max and a step, such as 1 to 10 in steps of 0.1.
//
// Ported from the old-scorecard prototype (src/scoring/scoring.ts, the scale checks in
// src/data/validation.ts and the tap grid in src/components/scoring/ScoreInput.tsx).
// Pure functions shared by the server (validation, scoring) and the judge's score sheet.

export const EPSILON = 1e-9;

/** New categories start with this range unless the director changes the pageant default. */
export const DEFAULT_SCALE = Object.freeze({ min: 1, max: 10, step: 0.1 });

// Server-side sanity limits, so a typo can't create a range nobody can score.
export const SCALE_LIMITS = Object.freeze({ maxValue: 1000, minStep: 0.001 });

const MAX_WHOLE_BUTTONS = 11;
const MAX_FRACTION_BUTTONS = 10;

/** The scale stored on a criterion row. */
export function scaleOf(criterion) {
  return { min: criterion.minScore, max: criterion.maxScore, step: criterion.step };
}

/** The pageant's default scale for new categories. */
export function defaultScaleOf(pageant) {
  return { min: pageant.defaultScaleMin, max: pageant.defaultScaleMax, step: pageant.defaultScaleStep };
}

/** Decimal places needed to show values on this step, e.g. 0.1 -> 1, 0.25 -> 2, 1 -> 0. */
export function stepDecimals(step) {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : Math.min(text.length - dot - 1, 6);
}

/** Decimal places needed for every value on the scale (a range like 0.5 to 9.5 by 1 needs one). */
export function scaleDecimals(scale) {
  return Math.max(stepDecimals(scale.step), stepDecimals(scale.min));
}

/** Rounds away floating point noise such as 9.700000000000001. */
export function roundTo(value, decimals) {
  return Number(value.toFixed(decimals));
}

export function isOnStep(value, scale) {
  const steps = (value - scale.min) / scale.step;
  return Math.abs(steps - Math.round(steps)) < EPSILON * Math.max(1, Math.abs(steps));
}

export function isValidScore(value, scale) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= scale.min - EPSILON &&
    value <= scale.max + EPSILON &&
    isOnStep(value, scale)
  );
}

/** Snaps a value to the nearest step and keeps it inside the scale. */
export function clampToScale(value, scale) {
  const snapped = scale.min + Math.round((value - scale.min) / scale.step) * scale.step;
  const clamped = Math.min(scale.max, Math.max(scale.min, snapped));
  return roundTo(clamped, scaleDecimals(scale));
}

/** Rounds a valid score to the scale's precision so it's stored without float noise. */
export function normalizeScore(value, scale) {
  return roundTo(value, scaleDecimals(scale));
}

export function formatScore(value, scale) {
  return value.toFixed(scaleDecimals(scale));
}

/** "1 to 10, in steps of 0.1" */
export function describeScale(scale) {
  return `${scale.min} to ${scale.max}, in steps of ${scale.step}`;
}

/** "1–10 by 0.1", for summaries. */
export function shortScale(scale) {
  return `${scale.min}–${scale.max} by ${scale.step}`;
}

export function sameScale(a, b) {
  return Math.abs(a.min - b.min) < EPSILON && Math.abs(a.max - b.max) < EPSILON && Math.abs(a.step - b.step) < EPSILON;
}

/**
 * Problems that make a scale unusable. Empty when the scale is fine.
 * The first five messages match the prototype word for word.
 */
export function scaleProblems(scale) {
  const { min, max, step } = scale;
  if (![min, max, step].every((n) => typeof n === "number" && Number.isFinite(n))) {
    return ["min, max and step must all be numbers"];
  }
  const problems = [];
  if (min < 0) problems.push("min can't be negative");
  if (max <= min) problems.push("max must be greater than min");
  if (step <= 0) problems.push("step must be greater than 0");
  if (max > SCALE_LIMITS.maxValue) problems.push(`max can't be more than ${SCALE_LIMITS.maxValue}`);
  if (step > 0 && step < SCALE_LIMITS.minStep) problems.push(`step must be at least ${SCALE_LIMITS.minStep}`);
  if (problems.length === 0) {
    const steps = (max - min) / step;
    if (Math.abs(steps - Math.round(steps)) > EPSILON * Math.max(1, steps)) {
      problems.push(`the range ${min} to ${max} doesn't divide evenly into steps of ${step}`);
    }
  }
  return problems;
}

/**
 * Tap-to-score buttons work when the scale is a short run of whole numbers (e.g. 1 to 10)
 * and the step divides 1 evenly (1, 0.5, 0.25, 0.1). Other scales, such as 0 to 100,
 * return null and the sheet falls back to a stepper.
 */
export function buildGrid(scale) {
  const { min, max, step } = scale;
  if (Math.abs(min - Math.round(min)) > EPSILON) return null;
  const wholes = [];
  for (let w = Math.round(min); w <= max + EPSILON; w++) {
    if (isOnStep(w, scale)) wholes.push(w);
  }
  if (wholes.length === 0 || wholes.length > MAX_WHOLE_BUTTONS) return null;
  if (step >= 1) return { wholes, fractions: [] };
  const perWhole = 1 / step;
  if (Math.abs(perWhole - Math.round(perWhole)) > EPSILON || Math.round(perWhole) > MAX_FRACTION_BUTTONS) return null;
  const decimals = stepDecimals(step);
  const fractions = Array.from({ length: Math.round(perWhole) }, (_, k) => Number((k * step).toFixed(decimals)));
  return { wholes, fractions };
}

/** Splits a score into the whole-number button and the fraction button it lights up. */
export function splitScore(value, scale) {
  if (value == null) return { whole: null, fraction: null };
  const whole = Math.floor(value + EPSILON);
  return { whole, fraction: roundTo(value - whole, stepDecimals(scale.step)) };
}

/** Score after tapping a whole number: keeps the current fraction unless that would pass the max. */
export function pickWhole(current, whole, scale) {
  const { fraction } = splitScore(current, scale);
  const next = whole + (fraction ?? 0);
  return next > scale.max + EPSILON ? whole : roundTo(next, scaleDecimals(scale));
}

/** Score after tapping a fraction; needs a whole number first. */
export function pickFraction(current, fraction, scale) {
  const { whole } = splitScore(current, scale);
  if (whole == null || whole + fraction > scale.max + EPSILON) return current;
  return roundTo(whole + fraction, scaleDecimals(scale));
}

/** Score after a stepper tap: starts at min (or max going down), then moves one step and stays in range. */
export function stepScore(current, direction, scale) {
  if (current == null) return direction > 0 ? scale.min : scale.max;
  return clampToScale(current + direction * scale.step, scale);
}

/** Parses what a judge typed. "" -> null; anything else -> a number (NaN if it isn't one). */
export function parseTyped(text) {
  const trimmed = String(text).trim();
  return trimmed === "" ? null : Number(trimmed);
}
