import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIELD,
  chooseDivision,
  entryState,
  readConsentAnswers,
  readRelation,
  relationError,
} from "../src/lib/holder.js";
import { PARENT_GUARDIAN, PHOTO_JUDGING, PHOTO_PUBLICITY, SELF, WAIVER } from "../src/lib/consent.js";

const form = (values) => (name) => values[name] ?? null;

test("entryState: draft, consent needed, registered", () => {
  assert.equal(entryState({ registeredAt: null }, { complete: true }), "draft");
  assert.equal(entryState({ registeredAt: new Date() }, { complete: false }), "consent");
  assert.equal(entryState({ registeredAt: new Date() }, { complete: true }), "registered");
});

test("readRelation accepts only the two relations", () => {
  assert.equal(readRelation(SELF), SELF);
  assert.equal(readRelation(PARENT_GUARDIAN), PARENT_GUARDIAN);
  assert.equal(readRelation("FRIEND"), null);
  assert.equal(readRelation(null), null);
});

test("relationError explains what to do", () => {
  assert.match(relationError(null, 10), /Choose who's filling this in/);
  assert.equal(relationError(PARENT_GUARDIAN, null), null);
  assert.equal(relationError(SELF, 18), null);
  assert.match(relationError(SELF, null), /date of birth/);
  assert.match(relationError(SELF, 12), /under 18/);
});

test("readConsentAnswers: waiver required only when the pageant has one", () => {
  const withWaiver = { waiverText: "Waiver" };
  const base = { [FIELD.photoPublicity]: "no" };
  assert.match(readConsentAnswers(form(base), withWaiver).error, /waiver/);
  const ok = readConsentAnswers(form({ ...base, [FIELD.waiver]: "yes" }), withWaiver);
  assert.deepEqual(ok.answers, { [WAIVER]: true, [PHOTO_JUDGING]: false, [PHOTO_PUBLICITY]: false });
  const none = readConsentAnswers(form({ [FIELD.photoPublicity]: "yes", [FIELD.photoJudging]: "yes" }), { waiverText: "" });
  assert.deepEqual(none.answers, { [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: true });
});

test("readConsentAnswers: photo consent required when a photo is needed, publicity needs an answer", () => {
  const p = { waiverText: "" };
  assert.match(readConsentAnswers(form({ [FIELD.photoPublicity]: "no" }), p, { photoNeeded: true }).error, /photo/);
  assert.match(readConsentAnswers(form({}), p).error, /Yes or No/);
  assert.match(readConsentAnswers(form({ [FIELD.photoPublicity]: "maybe" }), p).error, /Yes or No/);
});


test("chooseDivision: age placement unless a fitting division was picked by hand", () => {
  const divs = [
    { id: "tiny", minAge: 0, maxAge: 4 },
    { id: "little", minAge: 5, maxAge: 8 },
    { id: "open", minAge: null, maxAge: null },
  ];
  assert.deepEqual(
    { chosen: chooseDivision(divs, 6, "").chosen, placedByAge: chooseDivision(divs, 6, "").placedByAge },
    { chosen: "little", placedByAge: true },
  );
  assert.equal(chooseDivision(divs, 6, "open").chosen, "open");
  assert.equal(chooseDivision(divs, 6, "open").placedByAge, false);
  // A hand-picked division the age no longer fits gives way to the suggestion.
  assert.equal(chooseDivision(divs, 6, "tiny").chosen, "little");
  // No age: a hand pick stays, nothing is suggested.
  assert.equal(chooseDivision(divs, null, "tiny").chosen, "tiny");
  assert.equal(chooseDivision(divs, null, "").chosen, "");
  // No fitting division at all.
  const r = chooseDivision([{ id: "x", minAge: 5, maxAge: 6 }], 9, "");
  assert.equal(r.chosen, "");
  assert.equal(r.fits.length, 0);
});
