import { test } from "node:test";
import assert from "node:assert/strict";
import { describeAssignment, judgeProgress, judgeScores, judgeSections, judgesFor, missingScores } from "../src/lib/assignments.js";
import { computeResults } from "../src/lib/scoring.js";

const crit = (id) => ({ id, name: id, minScore: 1, maxScore: 10, step: 0.1, weight: 1 });
const events = [
  { id: "int", name: "Interview", kind: "COMPULSORY", weight: 50, allAgeGroups: true, ageGroupIds: [], criteria: [crit("int-s")], checklist: [] },
  { id: "gown", name: "Gown", kind: "COMPULSORY", weight: 50, allAgeGroups: true, ageGroupIds: [], criteria: [crit("gown-s")], checklist: [] },
  { id: "tal", name: "Talent", kind: "OPTIONAL", weight: 0, allAgeGroups: true, ageGroupIds: [], criteria: [crit("tal-s")], checklist: [] },
];
const divisions = [{ id: "tiny", name: "Tiny Miss" }, { id: "teen", name: "Teen Miss" }];
const contestants = [
  { id: "a", ageGroupId: "tiny", enteredEventIds: ["tal"] },
  { id: "b", ageGroupId: "teen", enteredEventIds: [] },
  { id: "c", ageGroupId: null, enteredEventIds: [] },
];
const everything = { id: "j1", allDivisions: true, allCategories: true, ageGroupIds: [], eventIds: [] };
const teenInterview = { id: "j2", allDivisions: false, allCategories: false, ageGroupIds: ["teen"], eventIds: ["int"] };

test("a judge scores only their divisions and categories", () => {
  assert.equal(judgeSections(everything, events, contestants).length, 7); // a: 3, b: 2, c: 2
  assert.deepEqual(
    judgeSections(teenInterview, events, contestants).map((s) => `${s.contestant.id}:${s.event.id}`),
    ["b:int"],
  );
  assert.equal(judgeScores(teenInterview, events[0], contestants[2]), false, "no division -> only all-division judges");
  assert.equal(judgeScores(everything, events[2], contestants[1]), false, "didn't enter Talent");
  assert.equal(describeAssignment(teenInterview, divisions, events), "Teen Miss · Interview");
  assert.equal(describeAssignment(everything, divisions, events), "All divisions · All categories");
});

test("missingScores lists what's left before a judge can submit", () => {
  const sections = new Map([["b:int", { scores: { "int-s": 8.5 } }]]);
  assert.deepEqual(missingScores(teenInterview, events, contestants, sections), []);
  assert.deepEqual(judgeProgress(teenInterview, events, contestants, sections), { done: 1, total: 1 });
  const left = missingScores(everything, events, contestants, sections);
  assert.equal(left.length, 6);
  assert.deepEqual(judgeProgress(everything, events, contestants, sections), { done: 1, total: 7 });
  // A cleared score counts as missing.
  assert.equal(missingScores(teenInterview, events, contestants, { "b:int": { scores: { "int-s": null } } }).length, 1);
});

test("completeness expects scores only from the judges assigned", () => {
  const judges = [everything, teenInterview];
  assert.equal(judgesFor(judges, events[0], contestants[1]), 2);
  assert.equal(judgesFor(judges, events[1], contestants[1]), 1);
  const scores = [
    { judgeId: "j1", contestantId: "b", criterionId: "int-s", value: 8 },
    { judgeId: "j2", contestantId: "b", criterionId: "int-s", value: 9 },
    { judgeId: "j1", contestantId: "b", criterionId: "gown-s", value: 7 },
  ];
  const { rows } = computeResults({ events, contestants: [contestants[1]], scores, judges });
  assert.equal(rows[0].completeness, 1, "Gown only expects judge 1");
  const old = computeResults({ events, contestants: [contestants[1]], scores, judgeCount: 2 });
  assert.equal(old.rows[0].completeness, 3 / 4, "without assignments every judge is expected");
});

test("scores from a judge no longer assigned don't count", () => {
  const moved = { ...teenInterview, eventIds: ["gown"] }; // was Interview, now Gown
  const scores = [
    { judgeId: "j1", contestantId: "b", criterionId: "int-s", value: 8 },
    { judgeId: "j2", contestantId: "b", criterionId: "int-s", value: 2 }, // left over from the old assignment
    { judgeId: "j1", contestantId: "b", criterionId: "gown-s", value: 6 },
    { judgeId: "j2", contestantId: "b", criterionId: "gown-s", value: 8 },
  ];
  const { rows } = computeResults({ events, contestants: [contestants[1]], scores, judges: [everything, moved] });
  assert.equal(rows[0].categories[0].criteria[0].average, 8, "only judge 1's Interview score counts");
  assert.equal(rows[0].categories[1].criteria[0].average, 7);
  assert.equal(rows[0].completeness, 1);
});

test("a category no judge is assigned to leaves the contestant incomplete", () => {
  const onlyInterview = { ...everything, allCategories: false, eventIds: ["int"] };
  const scores = [{ judgeId: "j1", contestantId: "b", criterionId: "int-s", value: 8 }];
  const { rows } = computeResults({ events, contestants: [contestants[1]], scores, judges: [onlyInterview] });
  assert.ok(rows[0].completeness < 1, "Gown has nobody scoring it");
});
