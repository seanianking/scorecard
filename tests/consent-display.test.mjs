import { test } from "node:test";
import assert from "node:assert/strict";
import { ONLINE, PAPER, PARENT_GUARDIAN, PHOTO_JUDGING, PHOTO_PUBLICITY, PHOTO_PUBLICITY_TEXT, WAIVER, consentHash, consentStatus } from "../src/lib/consent.js";
import {
  PAPER_FIELDS,
  consentBadges,
  consentsByContestant,
  countAgreedToOtherWording,
  describeConsentRows,
  describeSigner,
  describeWaiver,
  methodsUsed,
  readPaperAnswers,
} from "../src/lib/consent-display.js";

const form = (values) => (name) => values[name] ?? null;

test("readPaperAnswers reads yes / no / blank for each kind", () => {
  const { answers } = readPaperAnswers(
    form({ [PAPER_FIELDS[WAIVER]]: "yes", [PAPER_FIELDS[PHOTO_JUDGING]]: "", [PAPER_FIELDS[PHOTO_PUBLICITY]]: "no" }),
    { hasWaiver: true },
  );
  assert.deepEqual(answers, { [WAIVER]: true, [PHOTO_PUBLICITY]: false });
  assert.deepEqual(readPaperAnswers(form({}), { hasWaiver: false }).answers, {});
});

test("readPaperAnswers rejects odd values and a waiver answer when there's no waiver", () => {
  assert.ok(readPaperAnswers(form({ [PAPER_FIELDS[PHOTO_JUDGING]]: "on" }), { hasWaiver: true }).error);
  assert.ok(readPaperAnswers(form({ [PAPER_FIELDS[WAIVER]]: "yes" }), { hasWaiver: false }).error);
});

test("describeConsentRows and describeSigner word the change log", () => {
  assert.equal(
    describeConsentRows([
      { kind: WAIVER, granted: true },
      { kind: PHOTO_PUBLICITY, granted: false },
    ]),
    "Waiver agreed · Photo shared publicly declined",
  );
  assert.equal(
    describeSigner({ signedName: "Jane Doe", relation: PARENT_GUARDIAN, method: PAPER }),
    "signed by Jane Doe (Parent or guardian), on paper",
  );
});

test("describeWaiver gives sizes, not the wording", () => {
  assert.equal(describeWaiver(""), "No waiver");
  assert.equal(describeWaiver("  abc \r\n"), "Waiver set (3 characters)");
  assert.equal(describeWaiver("x".repeat(1234), { changed: true }), "Waiver changed (1,234 characters)");
});

const rec = (contestantId, kind, granted, text, sec, method = ONLINE) => ({
  id: `${contestantId}-${kind}-${sec}`,
  contestantId,
  kind,
  granted,
  textHash: consentHash(text),
  method,
  createdAt: new Date(`2026-12-01T00:00:${String(sec).padStart(2, "0")}Z`),
});

test("countAgreedToOtherWording counts each contestant's newest waiver agreement only", () => {
  const records = [
    rec("a", WAIVER, true, "old", 1), // agreed to old wording
    rec("b", WAIVER, true, "old", 1),
    rec("b", WAIVER, true, "new", 2), // already agreed to the new one
    rec("c", WAIVER, true, "old", 1),
    rec("c", WAIVER, false, "old", 2), // declined last, so not counted
    rec("d", PHOTO_JUDGING, true, "old", 1), // not a waiver
  ];
  assert.equal(countAgreedToOtherWording(records, "new"), 1);
  assert.equal(countAgreedToOtherWording(records, ""), 0);
});

test("consentsByContestant groups records", () => {
  const map = consentsByContestant([rec("a", WAIVER, true, "x", 1), rec("b", WAIVER, true, "x", 1), rec("a", PHOTO_JUDGING, true, "x", 2)]);
  assert.equal(map.get("a").length, 2);
  assert.equal(map.get("b").length, 1);
});

test("consentBadges flags missing, outdated and non-public consent for registered contestants", () => {
  const pageant = { waiverText: "new", requirePhoto: false };
  const records = [rec("a", WAIVER, true, "old", 1)];
  const labels = consentBadges(consentStatus(records, pageant), { registered: true }).map((b) => b.label);
  assert.deepEqual(labels, ["Consent needed", "Waiver outdated", "Photo not public"]);
  assert.deepEqual(consentBadges(consentStatus(records, pageant), { registered: false }), []);

  const done = [rec("a", WAIVER, true, "new", 2), rec("a", PHOTO_PUBLICITY, true, PHOTO_PUBLICITY_TEXT, 2)];
  assert.deepEqual(consentBadges(consentStatus(done, pageant), { registered: true }), []);
});

test("methodsUsed summarizes online and paper", () => {
  assert.equal(methodsUsed({}), "");
  assert.equal(methodsUsed({ [WAIVER]: { method: ONLINE } }), "Online");
  assert.equal(methodsUsed({ [WAIVER]: { method: PAPER } }), "Paper");
  assert.equal(methodsUsed({ [WAIVER]: { method: ONLINE }, [PHOTO_JUDGING]: { method: PAPER } }), "Online and paper");
});
