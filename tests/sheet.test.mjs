import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_ORDER, TEMPLATES, templatePlan } from "../src/lib/templates.js";
import { DEFAULT_QUICK_COMMENTS } from "../src/lib/quick-comments.js";
import {
  appliesToDivision,
  categoriesForContestant,
  sectionFraction,
  sectionStatus,
  sheetTotal,
  validateSection,
} from "../src/lib/sheet.js";
import {
  clearQueued,
  mergeQueued,
  nextVersion,
  queuePrefix,
  readQueue,
  retryDelay,
  sectionKey,
  toEntry,
  toSection,
  writeQueued,
} from "../src/lib/sheet-sync.js";

const scale = { minScore: 1, maxScore: 10, step: 0.1 };
const cat = (id, kind, weight, extra = {}) => ({
  id,
  name: id,
  kind,
  weight,
  allAgeGroups: true,
  ageGroupIds: [],
  criteria: [{ id: `${id}-score`, name: "Score", weight: 1, ...scale }],
  checklist: [],
  ...extra,
});

test("templates: four in the prototype's order, with the Natural comment sheet", () => {
  assert.deepEqual(TEMPLATE_ORDER, ["NATURAL", "GLITZ", "SCHOLARSHIP", "BLANK"]);
  const natural = templatePlan("NATURAL");
  assert.equal(natural.ageGroups.length, 8);
  assert.deepEqual(
    natural.events.map((e) => [e.name, e.kind, e.weight]),
    [
      ["Interview/Playtime", "COMPULSORY", 25],
      ["Personal Introduction", "COMPULSORY", 25],
      ["Casual Wear", "COMPULSORY", 25],
      ["Party wear/Formal wear", "COMPULSORY", 25],
      ["Liberty Girl", "OPTIONAL", 0],
      ["Fun Fashion", "OPTIONAL", 0],
      ["Talent", "OPTIONAL", 0],
    ],
  );
  assert.deepEqual(natural.events[1].checklist.map((c) => c.label), ["Name", "Age", "Where from?"]);
  assert.equal(natural.events[2].checklist.length, 5);
  assert.deepEqual(natural.events[0].criteria, [
    { name: "Score", minScore: 1, maxScore: 10, step: 0.1, weight: 1, sortOrder: 0 },
  ]);
  assert.deepEqual(natural.events.map((e) => e.sortOrder), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(natural.questions.map((q) => q.prompt), ["Bio"]);
  assert.deepEqual(natural.generalQuickComments.map((c) => c.text), DEFAULT_QUICK_COMMENTS);

  for (const key of TEMPLATE_ORDER) {
    const plan = templatePlan(key);
    const weights = plan.events.filter((e) => e.kind === "COMPULSORY").reduce((s, e) => s + e.weight, 0);
    assert.equal(weights, key === "BLANK" ? 0 : 100, `${key} weights total 100`);
    assert.ok(TEMPLATES[key].label && TEMPLATES[key].description);
  }
  const blank = templatePlan("BLANK");
  assert.equal(blank.events.length + blank.ageGroups.length + blank.questions.length, 0);
  assert.equal(blank.generalQuickComments.length, 8, "every pageant starts with the general quick comments");
  assert.throws(() => templatePlan("NOPE"));
});

test("categoriesForContestant: compulsory by division, optional by entry", () => {
  const all = cat("a", "COMPULSORY", 50);
  const teenOnly = cat("b", "COMPULSORY", 50, { allAgeGroups: false, ageGroupIds: ["teen"] });
  const talent = cat("t", "OPTIONAL", 0);
  const events = [all, teenOnly, talent];
  const teen = { id: "c1", ageGroupId: "teen", enteredEventIds: ["t"] };
  const tiny = { id: "c2", ageGroupId: "tiny", enteredEventIds: [] };
  const none = { id: "c3", ageGroupId: null, enteredEventIds: [] };
  assert.deepEqual(categoriesForContestant(events, teen), { compulsory: [all, teenOnly], optional: [talent] });
  assert.deepEqual(categoriesForContestant(events, tiny), { compulsory: [all], optional: [] });
  assert.deepEqual(categoriesForContestant(events, none).compulsory, [all], "no division: only all-division categories");
  assert.equal(appliesToDivision(teenOnly, null), false);
});

test("sheetTotal: score ÷ max × weight, like the prototype", () => {
  const events = [cat("a", "COMPULSORY", 25), cat("b", "COMPULSORY", 25), cat("c", "COMPULSORY", 50)];
  const scores = { a: { "a-score": 9.5 }, b: { "b-score": 8 }, c: {} };
  const total = sheetTotal(events, (id) => scores[id]);
  assert.deepEqual(total, { points: 43.75, possible: 100, scoredCount: 2, categoryCount: 3 });
});

test("sectionFraction weights sub-scores by max × weight", () => {
  const criteria = [
    { id: "x", maxScore: 10, weight: 2 },
    { id: "y", maxScore: 20, weight: 1 },
  ];
  // (8×2 + 10×1) / (10×2 + 20×1) = 26/40
  assert.deepEqual(sectionFraction(criteria, { x: 8, y: 10 }), { fraction: 0.65, scored: 2, total: 2, complete: true });
  assert.deepEqual(sectionFraction(criteria, new Map([["x", 8]])), { fraction: 0.4, scored: 1, total: 2, complete: false });
  assert.equal(sectionFraction([], {}).fraction, 0);
});

test("sectionStatus", () => {
  const event = cat("a", "COMPULSORY", 25);
  assert.equal(sectionStatus(event, undefined), "todo");
  assert.equal(sectionStatus(event, { scores: {}, ticks: [], comment: " " }), "todo");
  assert.equal(sectionStatus(event, { scores: {}, ticks: [], comment: "Great energy" }), "started");
  assert.equal(sectionStatus(event, { scores: { "a-score": 9 }, ticks: [], comment: "" }), "done");
});

test("validateSection checks scores against the current range", () => {
  const event = cat("Casual Wear", "COMPULSORY", 25, { checklist: [{ id: "x1", label: "Stopped at 1st X" }] });
  const ok = validateSection(event, {
    scores: [{ criterionId: "Casual Wear-score", value: 9.700000000000001 }],
    ticks: ["x1", "gone", "x1"],
    comment: "  Great Energy  ",
  });
  assert.deepEqual(ok, {
    data: { scores: [{ criterionId: "Casual Wear-score", value: 9.7 }], cleared: [], ticks: ["x1"], comment: "Great Energy" },
  });
  const bad = validateSection(event, { scores: [{ criterionId: "Casual Wear-score", value: 11 }], ticks: [], comment: "" });
  assert.match(bad.error, /doesn't fit the current range \(1 to 10, in steps of 0.1\)/);
  // A score for a criterion the director deleted is dropped rather than blocking the section.
  assert.deepEqual(validateSection(event, { scores: [{ criterionId: "nope", value: 5 }], ticks: [], comment: "Hi" }).data, {
    scores: [],
    cleared: [],
    ticks: [],
    comment: "Hi",
  });
  assert.match(validateSection(event, { scores: [], ticks: [], comment: "x".repeat(4001) }).error, /at most 4000/);
  const cleared = validateSection(event, { scores: [{ criterionId: "Casual Wear-score", value: null }], ticks: [], comment: "" });
  assert.deepEqual(cleared.data.cleared, ["Casual Wear-score"], "a cleared score is passed on for deletion");
  assert.deepEqual(cleared.data.scores, []);
});

function memoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("sync queue: write, read, merge and clear", () => {
  const storage = memoryStorage();
  storage.setItem("unrelated", "1");
  const prefix = queuePrefix("user1", "judge1");
  const section = { scores: { s1: 9.5, s2: null }, ticks: ["b", "a", "a"], comment: "Hi", version: 0 };
  const entry = toEntry("c1", "e1", section, 1000);
  assert.deepEqual(entry, { contestantId: "c1", eventId: "e1", version: 1000, scores: [{ criterionId: "s1", value: 9.5 }, { criterionId: "s2", value: null }], ticks: ["a", "b"], comment: "Hi" });
  writeQueued(storage, prefix, entry);
  storage.setItem(`${prefix}broken`, "{not json");
  const queue = readQueue(storage, prefix);
  assert.deepEqual([...queue.keys()], [sectionKey("c1", "e1")]);
  assert.deepEqual(toSection(queue.get("c1:e1")), { scores: { s1: 9.5, s2: null }, ticks: ["a", "b"], comment: "Hi", version: 1000 });

  // Newer on the tablet than on the server: the tablet's copy wins.
  const server = new Map([["c1:e1", { scores: {}, ticks: [], comment: "", version: 900 }]]);
  let merged = mergeQueued(server, queue);
  assert.equal(merged.merged.get("c1:e1").comment, "Hi");
  assert.deepEqual(merged.settled, []);
  // Server already has this version (or a newer one): it's settled.
  merged = mergeQueued(new Map([["c1:e1", { scores: {}, ticks: [], comment: "Hi", version: 1000 }]]), queue);
  assert.deepEqual(merged.settled, ["c1:e1"]);

  // Clearing only removes the version that was sent.
  writeQueued(storage, prefix, { ...entry, version: 1001 });
  clearQueued(storage, prefix, "c1:e1", 1000);
  assert.equal(readQueue(storage, prefix).size, 1, "edited again after sending, so it stays");
  clearQueued(storage, prefix, "c1:e1", 1001);
  assert.equal(readQueue(storage, prefix).size, 0);
  assert.equal(storage.getItem("unrelated"), "1");
});

test("versions only go up, and retries back off", () => {
  assert.equal(nextVersion(5000), 5000);
  assert.equal(nextVersion(5000, 7000), 7001, "a tablet clock behind the server still moves forward");
  assert.equal(nextVersion(5000, undefined, 4000), 5000);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(retryDelay), [2000, 5000, 10000, 20000, 30000, 30000]);
});

test("templates: new categories use the pageant's default score range", () => {
  const plan = templatePlan("GLITZ", { min: 0, max: 100, step: 1 });
  assert.deepEqual(plan.defaultScale, { min: 0, max: 100, step: 1 });
  for (const e of plan.events) {
    assert.deepEqual(e.criteria.map((c) => [c.minScore, c.maxScore, c.step]), [[0, 100, 1]]);
    assert.equal(e.allAgeGroups, true);
    if (e.kind === "OPTIONAL") assert.equal(e.weight, 0, "optional events don't count toward the total");
  }
  assert.ok(plan.events.find((e) => e.name === "Photogenic").quickComments.length > 0, "optional events keep their comments");
});

import { parkedPrefix, reconcileParked } from "../src/lib/sheet-sync.js";

test("changes for sections no longer on the sheet are set aside, then restored", () => {
  const storage = memoryStorage();
  const prefix = queuePrefix("u", "j");
  const parked = parkedPrefix("u", "j");
  writeQueued(storage, prefix, { contestantId: "c1", eventId: "e1", version: 1, scores: [], ticks: [], comment: "keep me" });
  writeQueued(storage, prefix, { contestantId: "c2", eventId: "e1", version: 1, scores: [], ticks: [], comment: "" });

  // The judge's assignment narrows: c1:e1 is no longer on their sheet.
  assert.deepEqual(reconcileParked(storage, prefix, parked, new Set(["c2:e1"])), { parked: 1, restored: 0 });
  assert.deepEqual([...readQueue(storage, prefix).keys()], ["c2:e1"]);
  assert.equal(readQueue(storage, parked).get("c1:e1").comment, "keep me", "kept, not deleted");

  // It comes back: the change returns to the queue to be sent.
  assert.deepEqual(reconcileParked(storage, prefix, parked, new Set(["c1:e1", "c2:e1"])), { parked: 0, restored: 1 });
  assert.equal(readQueue(storage, prefix).get("c1:e1").comment, "keep me");
  assert.equal(readQueue(storage, parked).size, 0);
});
