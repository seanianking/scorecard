import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildGrid,
  clampToScale,
  DEFAULT_SCALE,
  describeScale,
  formatScore,
  isOnStep,
  isValidScore,
  normalizeScore,
  parseTyped,
  pickFraction,
  pickWhole,
  scaleProblems,
  shortScale,
  splitScore,
  stepDecimals,
  stepScore,
} from "../src/lib/scales.js";

const TEN = { min: 1, max: 10, step: 0.1 };

test("stepDecimals counts the decimals a step needs", () => {
  assert.equal(stepDecimals(1), 0);
  assert.equal(stepDecimals(0.5), 1);
  assert.equal(stepDecimals(0.1), 1);
  assert.equal(stepDecimals(0.25), 2);
  assert.equal(stepDecimals(0.001), 3);
});

test("isValidScore accepts on-step values inside the range, despite float noise", () => {
  assert.equal(isValidScore(9.7, TEN), true);
  assert.equal(isValidScore(9.700000000000001, TEN), true);
  assert.equal(isValidScore(1, TEN), true);
  assert.equal(isValidScore(10, TEN), true);
  assert.equal(isValidScore(0.9, TEN), false, "below min");
  assert.equal(isValidScore(10.1, TEN), false, "above max");
  assert.equal(isValidScore(7.35, TEN), false, "off step");
  assert.equal(isValidScore(Number.NaN, TEN), false);
  assert.equal(isValidScore("7", TEN), false, "strings are not scores");
  assert.equal(isOnStep(8.5, { min: 0, max: 10, step: 0.5 }), true);
  assert.equal(isOnStep(8.3, { min: 0, max: 10, step: 0.5 }), false);
});

test("scaleProblems matches the prototype's messages", () => {
  assert.deepEqual(scaleProblems(TEN), []);
  assert.deepEqual(scaleProblems({ min: 1, max: Number.NaN, step: 1 }), ["min, max and step must all be numbers"]);
  assert.deepEqual(scaleProblems({ min: -1, max: 10, step: 1 }), ["min can't be negative"]);
  assert.deepEqual(scaleProblems({ min: 5, max: 5, step: 1 }), ["max must be greater than min"]);
  assert.deepEqual(scaleProblems({ min: 1, max: 10, step: 0 }), ["step must be greater than 0"]);
  assert.deepEqual(scaleProblems({ min: 1, max: 10, step: 2 }), ["the range 1 to 10 doesn't divide evenly into steps of 2"]);
  assert.deepEqual(scaleProblems({ min: 0, max: 100, step: 0.01 }), []);
  assert.deepEqual(scaleProblems({ min: 0, max: 5000, step: 1 }), ["max can't be more than 1000"]);
  assert.deepEqual(scaleProblems({ min: 0, max: 1, step: 0.0001 }), ["step must be at least 0.001"]);
});

test("describe and format", () => {
  assert.equal(describeScale(TEN), "1 to 10, in steps of 0.1");
  assert.equal(shortScale(TEN), "1–10 by 0.1");
  assert.equal(formatScore(9, TEN), "9.0");
  assert.equal(formatScore(9.25, { min: 0, max: 10, step: 0.25 }), "9.25");
  assert.equal(formatScore(1.5, { min: 0.5, max: 9.5, step: 1 }), "1.5", "decimals in min are kept");
  assert.equal(normalizeScore(9.700000000000001, TEN), 9.7);
  assert.deepEqual(DEFAULT_SCALE, { min: 1, max: 10, step: 0.1 });
});

test("clampToScale snaps to the nearest step and stays in range", () => {
  assert.equal(clampToScale(9.74, TEN), 9.7);
  assert.equal(clampToScale(12, TEN), 10);
  assert.equal(clampToScale(0, TEN), 1);
  assert.equal(clampToScale(1.6, { min: 0.5, max: 9.5, step: 1 }), 1.5);
});

test("buildGrid: whole buttons then fraction buttons, or null for a stepper", () => {
  assert.deepEqual(buildGrid(TEN), {
    wholes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    fractions: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9],
  });
  assert.deepEqual(buildGrid({ min: 0, max: 10, step: 0.5 }), { wholes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], fractions: [0, 0.5] });
  assert.deepEqual(buildGrid({ min: 1, max: 5, step: 1 }), { wholes: [1, 2, 3, 4, 5], fractions: [] });
  assert.deepEqual(buildGrid({ min: 0, max: 100, step: 10 }).wholes.length, 11);
  assert.equal(buildGrid({ min: 0, max: 100, step: 1 }), null, "too many whole numbers");
  assert.equal(buildGrid({ min: 0, max: 10, step: 0.01 }), null, "too many fractions");
  assert.equal(buildGrid({ min: 0.5, max: 9.5, step: 1 }), null, "min isn't whole");
  assert.equal(buildGrid({ min: 0, max: 9, step: 0.3 }), null, "step doesn't divide 1");
});

test("tapping whole numbers and fractions builds the score like the prototype", () => {
  assert.deepEqual(splitScore(9.7, TEN), { whole: 9, fraction: 0.7 });
  assert.deepEqual(splitScore(null, TEN), { whole: null, fraction: null });
  assert.equal(pickWhole(null, 8, TEN), 8);
  assert.equal(pickWhole(8.5, 9, TEN), 9.5, "keeps the fraction");
  assert.equal(pickWhole(9.5, 10, TEN), 10, "drops a fraction that would pass the max");
  assert.equal(pickFraction(9, 0.3, TEN), 9.3);
  assert.equal(pickFraction(null, 0.3, TEN), null, "needs a whole number first");
  assert.equal(pickFraction(10, 0.3, TEN), 10, "can't go past the max");
  assert.equal(stepScore(null, 1, TEN), 1);
  assert.equal(stepScore(null, -1, TEN), 10);
  assert.equal(stepScore(9.9, 1, TEN), 10);
  assert.equal(stepScore(10, 1, TEN), 10);
  assert.equal(parseTyped(" "), null);
  assert.equal(parseTyped("9.5"), 9.5);
  assert.ok(Number.isNaN(parseTyped("abc")));
});
