import { test } from "node:test";
import assert from "node:assert/strict";
import { computeResults, countedValues } from "../src/lib/scoring.js";
import { computeAwards, parseTieBreaks, rankWithTieBreaks } from "../src/lib/tabulation.js";

const crit = (id, maxScore = 10) => ({ id, name: id, minScore: 0, maxScore, step: 0.1, weight: 1 });
const ev = (id, name, weight, criteria, extra = {}) => ({
  id, name, kind: "COMPULSORY", weight, allAgeGroups: true, ageGroupIds: [], criteria, ...extra,
});
const s = (judgeId, contestantId, criterionId, value) => ({ judgeId, contestantId, criterionId, value });

test("countedValues drops one high and one low only with 3+ scores", () => {
  assert.deepEqual(countedValues([5, 9], true), [5, 9]);
  assert.deepEqual(countedValues([9, 5, 7], true), [7]);
  assert.deepEqual(countedValues([10, 10, 4, 6], true), [6, 10]);
  assert.deepEqual(countedValues([9, 5, 7], false), [9, 5, 7]);
});

test("dropHighLow changes the average and reports what was dropped", () => {
  const events = [ev("e1", "Interview", 100, [crit("c1")])];
  const contestants = [{ id: "a", ageGroupId: null, enteredEventIds: [] }];
  const scores = [s("j1", "a", "c1", 2), s("j2", "a", "c1", 8), s("j3", "a", "c1", 9)];
  const plain = computeResults({ events, contestants, scores, judgeCount: 3 }).rows[0];
  const dropped = computeResults({ events, contestants, scores, judgeCount: 3, dropHighLow: true }).rows[0];
  assert.equal(plain.totalPoints, 63.33);
  assert.equal(dropped.totalPoints, 80);
  assert.equal(dropped.categories[0].criteria[0].dropped, 2);
  assert.equal(dropped.categories[0].criteria[0].judgesScored, 3);
  assert.equal(dropped.completeness, 1);
});

const twoCats = [ev("e1", "Interview", 50, [crit("c1")]), ev("e2", "Talent", 50, [crit("c2")])];
const three = [
  { id: "a", ageGroupId: "g1", enteredEventIds: [] },
  { id: "b", ageGroupId: "g1", enteredEventIds: [] },
  { id: "c", ageGroupId: "g1", enteredEventIds: [] },
];
// a and b both total 80; b has the better Talent, a the better Interview. c is clearly last.
const tiedScores = [
  s("j1", "a", "c1", 9), s("j1", "a", "c2", 7),
  s("j1", "b", "c1", 7), s("j1", "b", "c2", 9),
  s("j1", "c", "c1", 5), s("j1", "c", "c2", 5),
];
const byId = (rows, id) => rows.find((r) => r.contestant.id === id);

test("equal totals share a rank and are flagged without tie-breaks", () => {
  const { rows } = computeResults({ events: twoCats, contestants: three, scores: tiedScores, judgeCount: 1 });
  assert.equal(byId(rows, "a").rank, 1);
  assert.equal(byId(rows, "b").rank, 1);
  assert.equal(byId(rows, "a").tied, true);
  assert.equal(byId(rows, "c").rank, 3);
  assert.equal(byId(rows, "c").tied, false);
});

test("tie-break categories separate equal totals in order", () => {
  const { rows } = computeResults({ events: twoCats, contestants: three, scores: tiedScores, judgeCount: 1, tieBreakEventIds: ["e2", "e1"] });
  assert.equal(byId(rows, "b").rank, 1);
  assert.equal(byId(rows, "a").rank, 2);
  assert.equal(byId(rows, "a").tied, false);
  assert.equal(byId(rows, "a").tieBrokenBy, "Talent");
  assert.equal(byId(rows, "b").tieBrokenBy, "Talent");
  assert.equal(byId(rows, "c").tieBrokenBy, null);
  const flipped = computeResults({ events: twoCats, contestants: three, scores: tiedScores, judgeCount: 1, tieBreakEventIds: ["e1"] });
  assert.equal(byId(flipped.rows, "a").rank, 1);
  assert.equal(byId(flipped.rows, "b").rank, 2);
});

test("still level after every tie-break: shared rank, next rank skips", () => {
  const list = [{ v: 5, categories: [] }, { v: 5, categories: [] }, { v: 4, categories: [] }];
  rankWithTieBreaks(list, (x) => x.v, [{ id: "zz", name: "Z" }]);
  assert.deepEqual(list.map((x) => [x.rank, x.tied]), [[1, true], [1, true], [3, false]]);
});

test("parseTieBreaks tolerates bad data and removes duplicates", () => {
  assert.deepEqual(parseTieBreaks('["a","b","a"]'), ["a", "b"]);
  assert.deepEqual(parseTieBreaks("not json"), []);
  assert.deepEqual(parseTieBreaks('{"a":1}'), []);
  assert.deepEqual(parseTieBreaks(null), []);
  assert.deepEqual(parseTieBreaks('[1,"",null,"x"]'), ["x"]);
});

// Two divisions with different categories: g1 has Interview + Talent, g2 only Interview.
const divEvents = [ev("e1", "Interview", 50, [crit("c1")]), ev("e2", "Talent", 50, [crit("c2")], { allAgeGroups: false, ageGroupIds: ["g1"] })];
const roster = [
  { id: "a", ageGroupId: "g1", enteredEventIds: [] }, // 9, 9 -> 90%
  { id: "b", ageGroupId: "g1", enteredEventIds: [] }, // 8, 10 -> 90%
  { id: "c", ageGroupId: "g2", enteredEventIds: [] }, // 9.5 -> 95%
  { id: "d", ageGroupId: "g2", enteredEventIds: [] }, // not scored
];
const rosterScores = [
  s("j1", "a", "c1", 9), s("j1", "a", "c2", 9),
  s("j1", "b", "c1", 8), s("j1", "b", "c2", 10),
  s("j1", "c", "c1", 9.5),
];
const award = (over) => ({ id: over.id, name: over.id, kind: "OVERALL", eventId: null, allAgeGroups: true, ageGroupIds: [], places: 1, exclusive: false, sortOrder: 0, ...over });

test("overall award compares share of the possible total across divisions", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1 });
  const [grand] = computeAwards({ rows, events: divEvents, awards: [award({ id: "grand", places: 3 })] });
  assert.deepEqual(grand.winners.map((w) => [w.contestant.id, w.place, w.tied]), [["c", 1, false], ["a", 2, true], ["b", 2, true]]);
  assert.equal(grand.candidates, 3, "the unscored contestant can't place");
  assert.equal(grand.provisional, true, "d isn't scored yet");
});

test("award tie-breaks, division scope and category awards", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1, tieBreakEventIds: ["e2"] });
  const results = computeAwards({
    rows,
    events: divEvents,
    tieBreakEventIds: ["e2"],
    awards: [
      award({ id: "g1hp", allAgeGroups: false, ageGroupIds: ["g1"], places: 2 }),
      award({ id: "talent", kind: "CATEGORY", eventId: "e2", sortOrder: 1 }),
    ],
  });
  assert.deepEqual(results[0].winners.map((w) => [w.contestant.id, w.place, w.tieBrokenBy]), [["b", 1, "Talent"], ["a", 2, "Talent"]]);
  assert.equal(results[0].provisional, false);
  assert.deepEqual(results[1].winners.map((w) => [w.contestant.id, w.percent]), [["b", 100]]);
});

test("exclusive awards skip anyone placed above, in sort order", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1 });
  const results = computeAwards({
    rows,
    events: divEvents,
    awards: [
      award({ id: "second", exclusive: true, sortOrder: 2 }),
      award({ id: "first", sortOrder: 1 }),
    ],
  });
  assert.deepEqual(results.map((r) => r.award.id), ["first", "second"]);
  assert.deepEqual(results[0].winners.map((w) => w.contestant.id), ["c"]);
  assert.deepEqual(results[1].winners.map((w) => w.contestant.id).sort(), ["a", "b"]);
});

test("a category award for a deleted category has no winners", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1 });
  const [r] = computeAwards({ rows, events: divEvents, awards: [award({ id: "x", kind: "CATEGORY", eventId: "gone" })] });
  assert.deepEqual(r.winners, []);
  assert.equal(r.event, null);
});

test("High Point and the division ranking agree when totals differ by less than 0.01", () => {
  // 7 judges; a and b round to the same 2-decimal total, and Talent breaks the tie for b.
  const events = [ev("e1", "Interview", 40, [crit("c1")]), ev("e2", "Talent", 35, [crit("c2")]), ev("e3", "Poise", 25, [crit("c3")])];
  const contestants = [{ id: "a", ageGroupId: "g", enteredEventIds: [] }, { id: "b", ageGroupId: "g", enteredEventIds: [] }];
  const spread = (cid, crit, values) => values.map((v, i) => s(`j${i}`, cid, crit, v));
  const sevenOf = (sum) => { const base = Math.round((sum / 7) * 10) / 10; const v = Array(7).fill(base); v[6] = Math.round((sum - base * 6) * 10) / 10; return v; };
  const scores = [
    ...spread("a", "c1", sevenOf(55.1)), ...spread("a", "c2", sevenOf(55.0)), ...spread("a", "c3", sevenOf(60)),
    ...spread("b", "c1", sevenOf(55.0)), ...spread("b", "c2", sevenOf(55.1)), ...spread("b", "c3", sevenOf(60)),
  ];
  const { rows } = computeResults({ events, contestants, scores, judgeCount: 7, tieBreakEventIds: ["e2"] });
  assert.equal(byId(rows, "a").totalPoints, byId(rows, "b").totalPoints);
  assert.equal(byId(rows, "b").rank, 1);
  const [hp] = computeAwards({ rows, events, tieBreakEventIds: ["e2"], awards: [award({ id: "hp", places: 2 })] });
  assert.deepEqual(hp.winners.map((w) => [w.contestant.id, w.tieBrokenBy]), [["b", "Talent"], ["a", "Talent"]]);
});

test("an exclusive award stays provisional while an award above it is", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1 });
  const results = computeAwards({
    rows,
    events: divEvents,
    awards: [
      award({ id: "hp", sortOrder: 0 }), // provisional: d isn't scored
      award({ id: "talent", kind: "CATEGORY", eventId: "e2", exclusive: true, sortOrder: 1 }), // g1 Talent fully scored
      award({ id: "open", kind: "CATEGORY", eventId: "e2", sortOrder: 2 }),
    ],
  });
  assert.equal(results[0].provisional, true);
  assert.equal(results[1].provisional, true);
  assert.equal(results[2].provisional, false, "a non-exclusive award doesn't depend on awards above");
});

test("optional-event standings use the tie-breaks, matching a category award", () => {
  const events = [ev("e1", "Interview", 100, [crit("c1")]), ev("e9", "Talent", 0, [crit("c9")], { kind: "OPTIONAL" })];
  const contestants = [{ id: "a", ageGroupId: "g", enteredEventIds: ["e9"] }, { id: "b", ageGroupId: "g", enteredEventIds: ["e9"] }];
  const scores = [s("j", "a", "c1", 9), s("j", "b", "c1", 7), s("j", "a", "c9", 7), s("j", "b", "c9", 7)];
  const out = computeResults({ events, contestants, scores, judgeCount: 1, tieBreakEventIds: ["e1", "e9"] });
  const standing = out.optionalStandings[0].groups.get("g");
  assert.deepEqual(standing.map((r) => [r.contestant.id, r.rank, r.tied]), [["a", 1, false], ["b", 2, false]]);
  const [best] = computeAwards({ rows: out.rows, events, tieBreakEventIds: ["e1", "e9"], awards: [award({ id: "t", kind: "CATEGORY", eventId: "e9" })] });
  assert.deepEqual(best.winners.map((w) => w.contestant.id), ["a"]);
});

test("empty-award reasons: nobody in scope vs everyone already placed", () => {
  const { rows } = computeResults({ events: divEvents, contestants: roster, scores: rosterScores, judgeCount: 1 });
  const [, nobody, taken] = computeAwards({
    rows,
    events: divEvents,
    awards: [
      award({ id: "g2", allAgeGroups: false, ageGroupIds: ["g2"], sortOrder: 0 }),
      award({ id: "none", allAgeGroups: false, ageGroupIds: [], sortOrder: 1 }),
      award({ id: "g2again", allAgeGroups: false, ageGroupIds: ["g2"], exclusive: true, sortOrder: 2 }),
    ],
  });
  assert.equal(nobody.inScope, 0);
  assert.equal(taken.scored, 1);
  assert.equal(taken.candidates, 0);
});
