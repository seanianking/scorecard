// Pure scoring logic (no DB access) so it is easy to test and reuse.
//
// Method (ported from the old-scorecard prototype, extended to several judges):
//  - For each contestant and score criterion, average the scores from every judge who scored it.
//  - A category's result is Σ(average × criterion weight) ÷ Σ(max × criterion weight). With the usual
//    single score per category this is average ÷ max. The average uses only the judges who scored
//    it; a criterion no judge has scored yet counts as 0.
//  - A compulsory category is worth (result × its weight) points, so a 9.5 average out of 10 in a
//    category weighted 25% earns 23.75 points.
//  - A contestant's total is the sum over the compulsory categories offered in their division; the
//    possible total is the sum of those categories' weights (100 when the weights add up to 100%).
//  - Contestants are ranked within their division by total points (to 2 decimal places). Ties are
//    broken by the pageant's tie-break categories in order (src/lib/tabulation.js); anyone still tied
//    shares the rank and is flagged `tied`. Totals are provisional until `completeness` reaches 1.
//  - With `dropHighLow`, each criterion scored by 3 or more judges drops its single highest and single
//    lowest score before averaging.
//  - Optional events don't count toward the total. Each one is ranked separately among the
//    contestants who entered it, within each division, by its result.

import { isValidScore, roundTo, scaleOf } from "./scales.js";
import { judgeScores, judgesFor } from "./assignments.js";
import { COMPULSORY, OPTIONAL, appliesToDivision, scoresContestantIn } from "./sheet.js";
import { exactFraction, rankWithTieBreaks } from "./tabulation.js";

const NO_DIVISION = "none";

/** Minimum scores on a criterion before the high and low are dropped. */
export const DROP_HIGH_LOW_MIN = 3;

/** The scores that count: with dropHighLow and enough judges, all but one highest and one lowest. */
export function countedValues(values, dropHighLow) {
  if (!dropHighLow || values.length < DROP_HIGH_LOW_MIN) return values;
  return [...values].sort((a, b) => a - b).slice(1, -1);
}

function categoryResult(event, valuesByCriterion, judgeCount, dropHighLow) {
  let earned = 0;
  let possible = 0;
  let entered = 0;
  let outOfRange = 0;
  const criteria = event.criteria.map((c) => {
    const values = valuesByCriterion.get(c.id) ?? [];
    entered += values.length;
    outOfRange += values.filter((v) => !isValidScore(v, scaleOf(c))).length;
    const counted = countedValues(values, dropHighLow);
    const average = counted.length ? counted.reduce((a, b) => a + b, 0) / counted.length : null;
    earned += (average ?? 0) * c.weight;
    possible += c.maxScore * c.weight;
    return {
      criterionId: c.id,
      name: c.name,
      maxScore: c.maxScore,
      weight: c.weight,
      average: average === null ? null : roundTo(average, 2),
      judgesScored: values.length,
      dropped: values.length - counted.length,
    };
  });
  const fraction = possible > 0 ? earned / possible : 0;
  return {
    eventId: event.id,
    name: event.name,
    kind: event.kind,
    weight: event.weight,
    fraction,
    percent: roundTo(fraction * 100, 1),
    points: event.kind === COMPULSORY ? roundTo(fraction * event.weight, 2) : null,
    criteria,
    entered,
    // A category nobody is assigned to still needs scoring, so it counts as at least one judge's worth.
    expected: event.criteria.length * Math.max(judgeCount, 1),
    outOfRange,
  };
}

/**
 * @param events      categories in setup order, each with criteria (see src/lib/sheet.js for shapes)
 * @param contestants registered contestants: { id, ageGroupId, enteredEventIds, ...anything else }
 * @param scores      [{ judgeId, contestantId, criterionId, value }]
 * @param judgeCount  judges on the pageant (used when `judges` isn't given)
 * @param judges      optional judges with assignments (src/lib/assignments.js); completeness then
 *                    expects scores only from the judges assigned to each contestant and category
 * @param dropHighLow drop each criterion's highest and lowest score when 3+ judges scored it
 * @param tieBreakEventIds  category ids, in order, used to separate equal totals
 */
export function computeResults({ events, contestants, scores, judgeCount = 0, judges, dropHighLow = false, tieBreakEventIds = [] }) {
  const expectedJudges = (event, contestant) => (judges ? judgesFor(judges, event, contestant) : judgeCount);
  // contestantId -> criterionId -> number[]. With assignments, only scores from judges assigned to that
  // contestant and category count (a judge moved off a category can no longer change those scores).
  const judgesById = judges ? new Map(judges.map((j) => [j.id, j])) : null;
  const eventByCriterion = new Map(events.flatMap((e) => e.criteria.map((c) => [c.id, e])));
  const contestantsById = new Map(contestants.map((c) => [c.id, c]));
  const byContestant = new Map();
  for (const s of scores) {
    if (judgesById) {
      const judge = judgesById.get(s.judgeId);
      const event = eventByCriterion.get(s.criterionId);
      const contestant = contestantsById.get(s.contestantId);
      if (!judge || !event || !contestant || !judgeScores(judge, event, contestant)) continue;
    }
    if (!byContestant.has(s.contestantId)) byContestant.set(s.contestantId, new Map());
    const m = byContestant.get(s.contestantId);
    if (!m.has(s.criterionId)) m.set(s.criterionId, []);
    m.get(s.criterionId).push(s.value);
  }

  const compulsory = events.filter((e) => e.kind === COMPULSORY);
  const optional = events.filter((e) => e.kind === OPTIONAL);

  const rows = contestants.map((contestant) => {
    const values = byContestant.get(contestant.id) ?? new Map();
    const categories = compulsory
      .filter((e) => appliesToDivision(e, contestant.ageGroupId))
      .map((e) => categoryResult(e, values, expectedJudges(e, contestant), dropHighLow));
    const totalPoints = categories.reduce((sum, c) => sum + c.fraction * c.weight, 0);
    const totalPossible = categories.reduce((sum, c) => sum + c.weight, 0);
    const entered = categories.reduce((sum, c) => sum + c.entered, 0);
    const expected = categories.reduce((sum, c) => sum + c.expected, 0);
    const optionalResults = optional
      .filter((e) => scoresContestantIn(e, contestant))
      .map((e) => categoryResult(e, values, expectedJudges(e, contestant), dropHighLow));
    return {
      contestant,
      categories,
      optional: optionalResults,
      totalPoints: roundTo(totalPoints, 2),
      totalPossible: roundTo(totalPossible, 2),
      percent: totalPossible ? roundTo((totalPoints / totalPossible) * 100, 1) : 0,
      // Share of the possible total (0..1), for comparing across divisions in overall awards. Built from
      // the same 2-decimal totals the division ranking uses, so the two never disagree on order.
      overallFraction: totalPossible ? roundTo(totalPoints, 2) / roundTo(totalPossible, 2) : 0,
      completeness: expected ? Math.min(1, entered / expected) : 0,
      outOfRange: categories.reduce((sum, c) => sum + c.outOfRange, 0),
    };
  });

  const groups = new Map();
  for (const row of rows) {
    const key = row.contestant.ageGroupId ?? NO_DIVISION;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const tieBreaks = tieBreakEventIds.map((id) => eventsById.get(id)).filter(Boolean);
  for (const list of groups.values()) rankWithTieBreaks(list, (r) => r.totalPoints, tieBreaks);

  // Optional events: per event, per division, entrants ranked by result.
  const optionalStandings = optional.map((event) => {
    const byDivision = new Map();
    for (const row of rows) {
      const result = row.optional.find((r) => r.eventId === event.id);
      if (!result) continue;
      const key = row.contestant.ageGroupId ?? NO_DIVISION;
      if (!byDivision.has(key)) byDivision.set(key, []);
      // categories/optional let the tie-breaks read this contestant's other results.
      byDivision.get(key).push({ contestant: row.contestant, result, percent: result.percent, categories: row.categories, optional: row.optional });
    }
    // Rank on the result itself; the 1-decimal percent is only for display.
    // Same tie-breaks as a category award for this event would use (never the event itself).
    const eventTieBreaks = tieBreaks.filter((e) => e.id !== event.id);
    for (const list of byDivision.values()) rankWithTieBreaks(list, (r) => exactFraction(r.result.fraction), eventTieBreaks);
    return { event, groups: byDivision };
  });

  return { rows, groups, optionalStandings };
}
