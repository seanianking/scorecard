import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PARENT_GUARDIAN,
  PHOTO_JUDGING,
  PHOTO_PUBLICITY,
  SELF,
  WAIVER,
  consentHash,
  consentRows,
  consentStatus,
  latestConsents,
  needsGuardian,
  readSignedName,
  relationAllowed,
  signingAge,
  waiverShownError,
  WAIVER_HASH_FIELD,
} from "../src/lib/consent.js";
import { placeInDivision } from "../src/lib/age.js";

const pageant = { waiverText: "I release the pageant.\r\n", requirePhoto: false };
const at = (s) => new Date(`2026-12-01T00:00:${String(s).padStart(2, "0")}Z`);

test("consentHash ignores line endings and outer whitespace", () => {
  assert.equal(consentHash("a\r\nb "), consentHash("a\nb"));
  assert.notEqual(consentHash("a"), consentHash("b"));
});

test("consentRows records only new answers, with a copy of the wording", () => {
  const recordedBy = { id: "u1", name: "Morgan" };
  const rows = consentRows({
    answers: { [WAIVER]: true, [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: false },
    pageant,
    existing: [],
    signedName: "Morgan Martinez",
    relation: PARENT_GUARDIAN,
    recordedBy,
  });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].text, "I release the pageant.");
  assert.equal(rows.find((r) => r.kind === PHOTO_PUBLICITY).granted, false);
  const existing = rows.map((r, i) => ({ ...r, id: `c${i}`, createdAt: at(i) }));
  const again = consentRows({ answers: { [WAIVER]: true, [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: false }, pageant, existing, signedName: "x", relation: PARENT_GUARDIAN, recordedBy });
  assert.deepEqual(again, []);
  const changed = consentRows({ answers: { [PHOTO_PUBLICITY]: true }, pageant, existing, signedName: "x", relation: PARENT_GUARDIAN, recordedBy });
  assert.equal(changed.length, 1);
  // no waiver in the pageant: nothing recorded for it
  assert.deepEqual(consentRows({ answers: { [WAIVER]: true }, pageant: { waiverText: "" }, existing: [], signedName: "x", relation: SELF }), []);
});

test("consentStatus: complete, outdated after the waiver changes, photo needed only with a photo", () => {
  const rows = consentRows({ answers: { [WAIVER]: true, [PHOTO_PUBLICITY]: false }, pageant, existing: [], signedName: "M", relation: PARENT_GUARDIAN }).map((r, i) => ({ ...r, id: `c${i}`, createdAt: at(i) }));
  let s = consentStatus(rows, pageant);
  assert.equal(s.waiver, "agreed");
  assert.equal(s.photoJudging, "missing");
  assert.equal(s.photoPublicity, "declined");
  assert.equal(s.complete, true);
  assert.equal(consentStatus(rows, pageant, { hasPhoto: true }).complete, false);
  assert.equal(consentStatus(rows, { ...pageant, requirePhoto: true }).complete, false);
  s = consentStatus(rows, { waiverText: "New wording" });
  assert.equal(s.waiver, "outdated");
  assert.equal(s.complete, false);
  assert.equal(consentStatus([], { waiverText: "" }).waiver, "none");
});

test("latestConsents picks the newest per kind", () => {
  const recs = [
    { id: "a", kind: WAIVER, granted: true, createdAt: at(1) },
    { id: "b", kind: WAIVER, granted: false, createdAt: at(5) },
    { id: "c", kind: PHOTO_JUDGING, granted: true, createdAt: at(2) },
  ];
  const l = latestConsents(recs);
  assert.equal(l[WAIVER].id, "b");
  assert.equal(l[PHOTO_JUDGING].id, "c");
});

test("guardian rules", () => {
  assert.equal(needsGuardian(17), true);
  assert.equal(needsGuardian(18), false);
  assert.equal(needsGuardian(null), true);
  assert.equal(relationAllowed(SELF, 18), true);
  assert.equal(relationAllowed(SELF, 12), false);
  assert.equal(relationAllowed(SELF, null), false);
  assert.equal(relationAllowed(PARENT_GUARDIAN, 30), true);
  assert.equal(relationAllowed("OTHER", 30), false);
  assert.equal(readSignedName("  Morgan   M "), "Morgan M");
  assert.equal(readSignedName("   "), null);
  assert.equal(readSignedName("x".repeat(101)), null);
});

test("placeInDivision suggests the only fitting (or only age-limited fitting) division", () => {
  const divs = [
    { id: "tiny", minAge: 0, maxAge: 4 },
    { id: "little", minAge: 5, maxAge: 8 },
    { id: "open", minAge: null, maxAge: null },
  ];
  assert.deepEqual(placeInDivision(divs, 6).fits.map((d) => d.id), ["little", "open"]);
  assert.equal(placeInDivision(divs, 6).suggested, "little");
  assert.equal(placeInDivision(divs, 40).suggested, "open");
  assert.equal(placeInDivision(divs, null).suggested, null);
  assert.deepEqual(placeInDivision(divs, null).fits.map((d) => d.id), ["open"]);
  const overlap = [{ id: "a", minAge: 5, maxAge: 10 }, { id: "b", minAge: 8, maxAge: 12 }];
  assert.equal(placeInDivision(overlap, 9).suggested, null);
  assert.equal(placeInDivision([{ id: "x", minAge: 5, maxAge: 6 }], 9).suggested, null);
});

test("consentRows: other relations and paper records count; force and matchSigner", () => {
  const paper = consentRows({ answers: { [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: false }, pageant, existing: [], signedName: "Pat", relation: PARENT_GUARDIAN, method: "PAPER" })
    .map((r, i) => ({ ...r, id: `p${i}`, createdAt: at(i) }));
  // the holder saving the same answers online records nothing
  assert.deepEqual(consentRows({ answers: { [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: false }, pageant, existing: paper, signedName: "M", relation: PARENT_GUARDIAN }), []);
  // a changed answer is recorded even though an older record from another relation matches it
  const older = [{ id: "o", kind: PHOTO_PUBLICITY, granted: true, textHash: paper[1].textHash, relation: SELF, method: "ONLINE", createdAt: at(0) }, { ...paper[1], createdAt: at(9) }];
  assert.equal(consentRows({ answers: { [PHOTO_PUBLICITY]: true }, pageant, existing: older, signedName: "M", relation: SELF }).length, 1);
  assert.equal(consentRows({ answers: { [PHOTO_JUDGING]: true }, pageant, existing: paper, signedName: "M", relation: SELF, force: true }).length, 1);
  assert.equal(consentRows({ answers: { [PHOTO_JUDGING]: true }, pageant, existing: paper, signedName: "Sam", relation: PARENT_GUARDIAN, method: "PAPER", matchSigner: true }).length, 1);
  assert.equal(consentRows({ answers: { [PHOTO_JUDGING]: true }, pageant, existing: paper, signedName: "Pat", relation: PARENT_GUARDIAN, method: "PAPER", matchSigner: true }).length, 0);
});

test("waiverShownError and signingAge", () => {
  const form = (h) => (k) => (k === WAIVER_HASH_FIELD ? h : null);
  assert.equal(waiverShownError(form(consentHash("I release the pageant.")), pageant), null);
  assert.match(waiverShownError(form(consentHash("old")), pageant), /changed/);
  assert.equal(waiverShownError(form(null), { waiverText: "" }), null);
  assert.equal(signingAge("2009-03-01", "2026-12-17"), 17);
  assert.equal(signingAge("2008-12-17", "2026-12-17"), 18);
  assert.equal(signingAge(null), null);
});
