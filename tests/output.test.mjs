import { test } from "node:test";
import assert from "node:assert/strict";
import { computeResults } from "../src/lib/scoring.js";
import { computeAwards } from "../src/lib/tabulation.js";
import { csvCell, csvFilename, emceeCards, ordinal, resultsCsv, scoresCsv, toCsv } from "../src/lib/output.js";

test("csvCell quotes, escapes and defuses formulas", () => {
  assert.equal(csvCell("Ava"), "Ava");
  assert.equal(csvCell('Say "hi", ok'), '"Say ""hi"", ok"');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  assert.equal(csvCell("=HYPERLINK(\"x\")"), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell(-2.5), "-2.5");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(NaN), "");
  assert.equal(csvCell(true), "yes");
});

test("toCsv adds a BOM and CRLF line endings", () => {
  assert.equal(toCsv([["a", 1], ["b", 2]]), "﻿a,1\r\nb,2\r\n");
});

test("csvFilename is safe", () => {
  assert.equal(csvFilename("Spring Sparkle 2026", "results"), "spring-sparkle-2026-results.csv");
  assert.equal(csvFilename("../../etc/passwd", "scores"), "etc-passwd-scores.csv");
  assert.equal(csvFilename("", ""), "results.csv");
});

test("ordinal", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]);
});

const crit = (id) => ({ id, name: id.toUpperCase(), minScore: 0, maxScore: 10, step: 0.1, weight: 1 });
const events = [
  { id: "e1", name: "Interview", kind: "COMPULSORY", weight: 100, allAgeGroups: true, ageGroupIds: [], criteria: [crit("c1")] },
  { id: "e2", name: "Talent", kind: "OPTIONAL", weight: 0, allAgeGroups: true, ageGroupIds: [], criteria: [crit("c2")] },
];
const divisions = [{ id: "g1", name: "Teen" }];
const contestants = [
  { id: "a", ageGroupId: "g1", displayName: "Ava", contestantNumber: 1, enteredEventIds: ["e2"] },
  { id: "b", ageGroupId: "g1", displayName: "=Bad", contestantNumber: 2, enteredEventIds: [] },
  { id: "c", ageGroupId: "g1", displayName: "Cleo", contestantNumber: 3, enteredEventIds: [] },
  { id: "d", ageGroupId: null, displayName: "Dot", contestantNumber: 4, enteredEventIds: [] },
];
const judges = [
  { id: "j1", name: "Jo", allDivisions: true, allCategories: true, ageGroupIds: [], eventIds: [] },
  { id: "j2", name: "", allDivisions: false, allCategories: true, ageGroupIds: ["g1"], eventIds: [] },
];
const s = (judgeId, contestantId, criterionId, value) => ({ judgeId, contestantId, criterionId, value });
const scores = [
  s("j1", "a", "c1", 9), s("j1", "b", "c1", 8), s("j1", "c", "c1", 7), s("j1", "d", "c1", 6),
  s("j2", "a", "c1", 9), s("j2", "b", "c1", 8), s("j2", "c", "c1", 7),
  s("j2", "d", "c1", 10), // j2 isn't assigned to "no division": kept but doesn't count
  s("j1", "a", "c2", 8),
];

test("results CSV: by division then rank, points per category", () => {
  const results = computeResults({ events, contestants, scores, judges });
  const rows = resultsCsv({ events, divisions, ...results });
  assert.deepEqual(rows[0], ["Division", "Rank", "Tied", "Number", "Name", "Interview (points of 100)", "Total", "Possible", "Percent", "Scored (%)", "Talent (%)"]);
  assert.deepEqual(rows.slice(1).map((r) => [r[0], r[1], r[4], r[6]]), [
    ["Teen", 1, "Ava", 90], ["Teen", 2, "=Bad", 80], ["Teen", 3, "Cleo", 70], ["No division", 1, "Dot", 60],
  ]);
  assert.equal(rows[1][10], 80);
  assert.equal(rows[2][10], null);
  assert.match(toCsv(rows), /'=Bad/);
});

test("scores CSV lists every score with judge and whether it counts", () => {
  const rows = scoresCsv({ events, divisions, contestants, judges, scores });
  assert.equal(rows.length, 1 + scores.length);
  assert.deepEqual(rows[1], ["Teen", 1, "Ava", "Interview", "C1", "Judge 1 (Jo)", 9, true]);
  assert.deepEqual(rows[2], ["Teen", 1, "Ava", "Interview", "C1", "Judge 2", 9, true]);
  assert.deepEqual(rows[3], ["Teen", 1, "Ava", "Talent", "C2", "Judge 1 (Jo)", 8, true]);
  const dot = rows.filter((r) => r[2] === "Dot");
  assert.deepEqual(dot.map((r) => r[7]), [true, false]);
});

test("emcee cards read the lowest place first and the winner last", () => {
  const results = computeResults({ events, contestants, scores, judges });
  const awards = computeAwards({
    rows: results.rows,
    events,
    awards: [{ id: "hp", name: "High Point", kind: "OVERALL", eventId: null, allAgeGroups: true, ageGroupIds: [], places: 2, exclusive: false, sortOrder: 0 }],
  });
  const cards = emceeCards({ divisions, ...results, awards, places: 2 });
  assert.deepEqual(cards.map((c) => c.kind), ["DIVISION", "OPTIONAL", "DIVISION", "AWARD"]);
  assert.deepEqual(cards[0].lines.map((l) => [l.placeLabel, l.label]), [["2nd", "#2 =Bad"], ["1st", "#1 Ava"]]);
  assert.equal(cards[0].subtitle, "Top 2 of 3");
  assert.equal(cards[1].title, "Talent — Teen");
  assert.equal(cards[2].title, "No division");
  assert.deepEqual(cards[3].lines.map((l) => l.label), ["#2 =Bad", "#1 Ava"]);
  assert.equal(cards[3].provisional, false);
});

test("emcee cards: tied contestants are read together; places is clamped", () => {
  const tie = [s("j1", "a", "c1", 8), s("j1", "b", "c1", 8), s("j1", "c", "c1", 5)];
  const results = computeResults({ events, contestants: contestants.slice(0, 3), scores: tie, judgeCount: 1 });
  const [card] = emceeCards({ divisions, ...results, places: 99 });
  assert.deepEqual(card.lines.map((l) => [l.place, l.tied, l.label]), [[3, false, "#3 Cleo"], [1, true, "#1 Ava"], [1, true, "#2 =Bad"]]);
  const [one] = emceeCards({ divisions, ...results, places: 0 });
  assert.equal(one.lines.length, 3, "0 falls back to the default of 3");
});

test("emcee cards don't announce a division where nobody can place", () => {
  const talentTeenOnly = [{ ...events[0], allAgeGroups: false, ageGroupIds: ["g1"] }];
  const two = [...divisions, { id: "g2", name: "Mini" }];
  const roster = [...contestants.slice(0, 2), { id: "m", ageGroupId: "g2", displayName: "Mo", contestantNumber: 9, enteredEventIds: [] }];
  const results = computeResults({ events: talentTeenOnly, contestants: roster, scores: [s("j1", "a", "c1", 9)], judgeCount: 1 });
  const cards = emceeCards({ divisions: two, ...results });
  const mini = cards.find((c) => c.title === "Mini");
  assert.equal(mini.empty, true);
  assert.deepEqual(mini.lines, []);
  assert.equal(mini.emptyReason, "No category counts toward a total in this division.");
  const teen = cards.find((c) => c.title === "Teen");
  assert.deepEqual(teen.lines.map((l) => l.label), ["#1 Ava"], "the unscored contestant isn't read out");
  const none = emceeCards({ divisions, ...computeResults({ events, contestants: contestants.slice(0, 2), scores: [], judgeCount: 1 }) });
  assert.equal(none[0].emptyReason, "No one scored yet.");
});

test("empty award cards give the same reason as the Results page", () => {
  const results = computeResults({ events, contestants, scores, judges });
  const awards = computeAwards({
    rows: results.rows,
    events,
    awards: [
      { id: "a1", name: "All", kind: "OVERALL", eventId: null, allAgeGroups: true, ageGroupIds: [], places: 4, exclusive: false, sortOrder: 0 },
      { id: "a2", name: "Again", kind: "OVERALL", eventId: null, allAgeGroups: true, ageGroupIds: [], places: 1, exclusive: true, sortOrder: 1 },
      { id: "a3", name: "Gone", kind: "CATEGORY", eventId: "deleted", allAgeGroups: true, ageGroupIds: [], places: 1, exclusive: false, sortOrder: 2 },
    ],
  });
  const cards = emceeCards({ divisions, ...results, awards }).filter((c) => c.kind === "AWARD");
  assert.deepEqual(cards.map((c) => c.emptyReason), [null, "Everyone eligible already placed in an award above.", "Its category was deleted."]);
});
