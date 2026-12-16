import { test } from "node:test";
import assert from "node:assert/strict";
import { computeResults } from "../src/lib/scoring.js";
import { ageOn, parseDateInput } from "../src/lib/age.js";

const crit = (id, maxScore, weight = 1) => ({ id, name: id, minScore: 0, maxScore, step: 0.1, weight });
const events = [
  // Compulsory, all divisions, worth 60% of the total; two sub-scores weighted 1:2.
  { id: "e1", name: "Interview", kind: "COMPULSORY", weight: 60, allAgeGroups: true, ageGroupIds: [], criteria: [crit("c1", 10), crit("c2", 10, 2)] },
  // Compulsory, only division g1, worth 40%.
  { id: "e2", name: "Fitness", kind: "COMPULSORY", weight: 40, allAgeGroups: false, ageGroupIds: ["g1"], criteria: [crit("c3", 20)] },
  // Optional event, ranked separately among entrants.
  { id: "e3", name: "Talent", kind: "OPTIONAL", weight: 0, allAgeGroups: true, ageGroupIds: [], criteria: [crit("c4", 10)] },
];

const contestants = [
  { id: "a", ageGroupId: "g1", enteredEventIds: ["e3"] },
  { id: "b", ageGroupId: "g1", enteredEventIds: [] },
  { id: "c", ageGroupId: "g2", enteredEventIds: ["e3"] },
];

const s = (judgeId, contestantId, criterionId, value) => ({ judgeId, contestantId, criterionId, value });

test("category result × category weight, summed over the categories in the contestant's division", () => {
  const scores = [
    s("j1", "a", "c1", 8), s("j2", "a", "c1", 6), // avg 7
    s("j1", "a", "c2", 9), s("j2", "a", "c2", 9), // avg 9; Interview = (7 + 9×2) / 30 = 0.8333 → 50 pts
    s("j1", "a", "c3", 15), s("j2", "a", "c3", 17), // avg 16 / 20 = 0.8 → 32 pts
    s("j1", "a", "c4", 8), // Talent 80%, not in the total
    s("j1", "b", "c3", 20), // Fitness only → 40 pts
    s("j1", "c", "c1", 10), s("j1", "c", "c2", 10), s("j2", "c", "c1", 10), s("j2", "c", "c2", 10),
    s("j1", "c", "c4", 9),
  ];
  const { rows, groups, optionalStandings } = computeResults({ events, contestants, scores, judgeCount: 2 });
  const [a, b, c] = ["a", "b", "c"].map((id) => rows.find((r) => r.contestant.id === id));

  assert.equal(a.totalPoints, 82);
  assert.equal(a.totalPossible, 100);
  assert.equal(a.percent, 82);
  assert.equal(a.categories[0].points, 50);
  assert.equal(a.categories[1].points, 32);
  assert.equal(a.completeness, 1);
  assert.equal(a.optional.length, 1);
  assert.equal(a.optional[0].percent, 80);
  assert.equal(a.optional[0].points, null, "optional events earn no points toward the total");

  assert.equal(b.totalPoints, 40);
  assert.equal(b.completeness, 1 / 6);
  assert.equal(b.categories[0].criteria[0].average, null);
  assert.equal(b.optional.length, 0, "didn't enter Talent");

  // Fitness isn't offered in g2, so c is out of 60 points and ranked only against g2.
  assert.equal(c.categories.length, 1);
  assert.equal(c.totalPossible, 60);
  assert.equal(c.totalPoints, 60);
  assert.equal(c.percent, 100);

  assert.equal(a.rank, 1);
  assert.equal(b.rank, 2);
  assert.equal(c.rank, 1);
  assert.equal(groups.get("g1").length, 2);

  const talent = optionalStandings.find((o) => o.event.id === "e3");
  assert.deepEqual([...talent.groups.keys()].sort(), ["g1", "g2"]);
  assert.equal(talent.groups.get("g1")[0].contestant.id, "a");
  assert.equal(talent.groups.get("g1")[0].rank, 1);
  assert.equal(talent.groups.get("g2")[0].percent, 90);
});

test("ties share a rank", () => {
  const scores = [s("j1", "a", "c3", 15), s("j1", "b", "c3", 15)];
  const { rows } = computeResults({ events, contestants: contestants.slice(0, 2), scores, judgeCount: 1 });
  assert.deepEqual(rows.map((r) => r.rank), [1, 1]);
});

test("flags scores outside the current range", () => {
  const scores = [s("j1", "a", "c1", 12), s("j1", "a", "c2", 5.05)];
  const { rows } = computeResults({ events, contestants: contestants.slice(0, 1), scores, judgeCount: 1 });
  assert.equal(rows[0].outOfRange, 2);
});

test("handles no categories and no judges without dividing by zero", () => {
  const { rows } = computeResults({ events: [], contestants, scores: [], judgeCount: 0 });
  assert.equal(rows[0].percent, 0);
  assert.equal(rows[0].completeness, 0);
  assert.equal(rows[0].totalPossible, 0);
});

test("ageOn counts birthdays correctly", () => {
  const dob = parseDateInput("2010-06-15");
  assert.equal(ageOn(dob, parseDateInput("2026-06-14")), 15);
  assert.equal(ageOn(dob, parseDateInput("2026-06-15")), 16);
  assert.equal(ageOn(parseDateInput("2008-02-29"), parseDateInput("2026-02-28")), 17);
  assert.equal(ageOn(parseDateInput("2008-02-29"), parseDateInput("2026-03-01")), 18);
});

test("parseDateInput rejects junk", () => {
  assert.equal(parseDateInput("2026-13-45"), null);
  assert.equal(parseDateInput("not a date"), null);
  assert.equal(parseDateInput(undefined), null);
});

import { appendComment, DEFAULT_QUICK_COMMENTS, hasComment } from "../src/lib/quick-comments.js";

test("quick comments: 8 unique defaults", () => {
  assert.equal(DEFAULT_QUICK_COMMENTS.length, 8);
  assert.equal(new Set(DEFAULT_QUICK_COMMENTS.map((c) => c.toLowerCase())).size, 8);
  assert.ok(DEFAULT_QUICK_COMMENTS.includes("Love the dress!"));
  assert.ok(DEFAULT_QUICK_COMMENTS.includes("Over time on walk."));
});

test("quick comments: first pick fills, later picks append on new lines, freeform kept", () => {
  let fb = appendComment("", "Love the dress!");
  assert.equal(fb, "Love the dress!");
  fb = appendComment(fb, "Over time on walk.");
  assert.equal(fb, "Love the dress!\nOver time on walk.");
  fb = appendComment("My own note.  \n\n", "Great stage presence.");
  assert.equal(fb, "My own note.\nGreat stage presence.");
  assert.equal(appendComment("x", "   "), "x");
});

test("quick comments: refuses to exceed the feedback limit", () => {
  assert.equal(appendComment("a".repeat(3995), "Love the dress!", 4000), null);
});

test("quick comments: hasComment matches whole lines only", () => {
  assert.ok(hasComment("Mine\nLove the dress!", "Love the dress!"));
  assert.ok(!hasComment("I love the dress! so much", "Love the dress!"));
});
