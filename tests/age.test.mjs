import { test } from "node:test";
import assert from "node:assert/strict";
import { ageOn, fitsAgeGroup, formatAgeRange, hasAgeLimits, parseDateInput, toDateInput } from "../src/lib/age.js";

test("formatAgeRange covers every combination of limits", () => {
  assert.equal(formatAgeRange({ minAge: 5, maxAge: 7 }), "Ages 5–7");
  assert.equal(formatAgeRange({ minAge: 4, maxAge: 4 }), "Age 4");
  assert.equal(formatAgeRange({ minAge: 13, maxAge: null }), "Ages 13 and up");
  assert.equal(formatAgeRange({ minAge: null, maxAge: 4 }), "Up to age 4");
  assert.equal(formatAgeRange({ minAge: 0, maxAge: 2 }), "Ages 0–2", "0 is a real limit");
  assert.equal(formatAgeRange({ minAge: null, maxAge: null }), "");
  assert.equal(formatAgeRange({}), "");
  assert.equal(formatAgeRange(null), "");
  assert.equal(formatAgeRange(undefined), "");
});

test("hasAgeLimits", () => {
  assert.equal(hasAgeLimits({ minAge: null, maxAge: null }), false);
  assert.equal(hasAgeLimits({ minAge: 0, maxAge: null }), true);
  assert.equal(hasAgeLimits({ minAge: null, maxAge: 9 }), true);
  assert.equal(hasAgeLimits(null), false);
});

test("fitsAgeGroup: inclusive limits, open ends, and no limits", () => {
  const littleMiss = { minAge: 7, maxAge: 9 };
  assert.equal(fitsAgeGroup(littleMiss, 6), false);
  assert.equal(fitsAgeGroup(littleMiss, 7), true);
  assert.equal(fitsAgeGroup(littleMiss, 9), true);
  assert.equal(fitsAgeGroup(littleMiss, 10), false);

  const miss = { minAge: 19, maxAge: null };
  assert.equal(fitsAgeGroup(miss, 18), false);
  assert.equal(fitsAgeGroup(miss, 60), true);

  const baby = { minAge: null, maxAge: 2 };
  assert.equal(fitsAgeGroup(baby, 0), true);
  assert.equal(fitsAgeGroup(baby, 3), false);

  const open = { minAge: null, maxAge: null };
  assert.equal(fitsAgeGroup(open, 12), true);
  assert.equal(fitsAgeGroup(open, null), true, "a division without ages takes anyone, even with no date of birth");

  assert.equal(fitsAgeGroup(littleMiss, null), false, "a division with ages needs an age");
  assert.equal(fitsAgeGroup(miss, undefined), false);
});

test("ageOn counts whole years on the event date", () => {
  const eventDate = new Date("2027-04-17T00:00:00Z");
  assert.equal(ageOn(new Date("2014-03-02T00:00:00Z"), eventDate), 13);
  assert.equal(ageOn(new Date("2014-04-17T00:00:00Z"), eventDate), 13, "birthday on the event date counts");
  assert.equal(ageOn(new Date("2014-04-18T00:00:00Z"), eventDate), 12);
  assert.equal(fitsAgeGroup({ minAge: 13, maxAge: 15 }, ageOn(new Date("2014-03-02T00:00:00Z"), eventDate)), true);
});

test("date inputs round-trip as UTC dates", () => {
  assert.equal(toDateInput(parseDateInput("2020-06-01")), "2020-06-01");
  assert.equal(parseDateInput("06/01/2020"), null);
  assert.equal(parseDateInput("2020-13-45"), null);
  assert.equal(parseDateInput(undefined), null);
  assert.equal(toDateInput(null), "");
});
