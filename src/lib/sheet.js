// The judge's score sheet: which categories a contestant is scored in, and one judge's weighted total.
//
// Pure functions shared by the server (loading, validating saves) and the client sheet. They mirror the
// prototype's categoriesForContestant and sheetTotal (old-scorecard src/scoring/scoring.ts).
//
// Shapes used here (plain objects, safe to send to the browser):
//   event      { id, name, kind: "COMPULSORY" | "OPTIONAL", weight, allAgeGroups, ageGroupIds: string[],
//                criteria: [{ id, name, minScore, maxScore, step, weight }], checklist: [{ id, label }] }
//   contestant { id, ageGroupId: string | null, enteredEventIds: string[] }
//   scores     Map or plain object of criterionId -> number | null

import { describeScale, isValidScore, normalizeScore, roundTo, scaleOf } from "./scales.js";
import { FEEDBACK_MAX_LENGTH } from "./quick-comments.js";

export const COMPULSORY = "COMPULSORY";
export const OPTIONAL = "OPTIONAL";
export const CATEGORY_KINDS = [COMPULSORY, OPTIONAL];

const get = (scores, id) => (scores instanceof Map ? scores.get(id) : scores?.[id]) ?? null;

/** True when the category is offered in this division. */
export function appliesToDivision(event, ageGroupId) {
  return Boolean(event.allAgeGroups || (ageGroupId && event.ageGroupIds?.includes(ageGroupId)));
}

/**
 * The categories a judge scores for this contestant, in setup order: compulsory categories offered in
 * the contestant's division, then the optional events the contestant entered.
 */
export function categoriesForContestant(events, contestant) {
  return {
    compulsory: events.filter((e) => e.kind === COMPULSORY && scoresContestantIn(e, contestant)),
    optional: events.filter((e) => e.kind === OPTIONAL && scoresContestantIn(e, contestant)),
  };
}

/**
 * True when the judge scores this contestant in this category: a compulsory category offered in their
 * division, or an optional event they entered that is still offered in their division (a director can
 * narrow an event's divisions after contestants entered it).
 */
export function scoresContestantIn(event, contestant) {
  if (!appliesToDivision(event, contestant.ageGroupId)) return false;
  return event.kind === COMPULSORY || (contestant.enteredEventIds ?? []).includes(event.id);
}

/**
 * One judge's result in one category: Σ(score × weight) ÷ Σ(max × weight) over its scores.
 * With a single score this is score ÷ max, as in the prototype. Unscored criteria count as 0.
 */
export function sectionFraction(criteria, scores) {
  let earned = 0;
  let possible = 0;
  let scored = 0;
  for (const c of criteria) {
    const value = get(scores, c.id);
    possible += c.maxScore * c.weight;
    if (value != null) {
      earned += value * c.weight;
      scored++;
    }
  }
  return {
    fraction: possible > 0 ? earned / possible : 0,
    scored,
    total: criteria.length,
    complete: criteria.length > 0 && scored === criteria.length,
  };
}

/**
 * One judge's weighted total for one contestant. Each compulsory category contributes
 * (score ÷ max) × weight, so a 9.5 out of 10 in a category weighted 25% is worth 23.75 points.
 * Optional events don't count. `scoresFor(eventId)` returns that category's scores.
 */
export function sheetTotal(compulsory, scoresFor) {
  let points = 0;
  let possible = 0;
  let scoredCount = 0;
  for (const event of compulsory) {
    possible += event.weight;
    const section = sectionFraction(event.criteria, scoresFor(event.id));
    if (section.scored > 0) points += section.fraction * event.weight;
    if (section.complete) scoredCount++;
  }
  return {
    points: roundTo(points, 4),
    possible: roundTo(possible, 4),
    scoredCount,
    categoryCount: compulsory.length,
  };
}

/** "done" when every score is in, "started" when anything was entered, otherwise "todo". */
export function sectionStatus(event, section) {
  if (!section) return "todo";
  const { complete, scored } = sectionFraction(event.criteria, section.scores);
  if (complete) return "done";
  return scored > 0 || section.ticks?.length > 0 || section.comment?.trim() ? "started" : "todo";
}

/**
 * Checks one section a judge is saving against the category's current setup.
 * Returns { data } ready to store, or { error } to show the judge. `data.cleared` lists the scores the
 * judge cleared (sent as null), which the server deletes.
 */
export function validateSection(event, entry) {
  const criteria = new Map(event.criteria.map((c) => [c.id, c]));
  const scores = [];
  const cleared = [];
  const seen = new Set();
  for (const { criterionId, value } of entry.scores) {
    const criterion = criteria.get(criterionId);
    // A score for a criterion the director has since deleted is dropped (its scores were deleted with
    // it), so it can't block the rest of the section from saving.
    if (!criterion) continue;
    if (seen.has(criterionId)) return { error: `${event.name}: a score was sent twice.` };
    seen.add(criterionId);
    if (value === null) {
      cleared.push(criterionId);
      continue;
    }
    const scale = scaleOf(criterion);
    if (!isValidScore(value, scale)) {
      const label = event.criteria.length > 1 ? `${event.name}, ${criterion.name}` : event.name;
      return { error: `${label}: ${value} doesn't fit the current range (${describeScale(scale)}). Please score again.` };
    }
    scores.push({ criterionId, value: normalizeScore(value, scale) });
  }
  // Ticks for checklist items the director has since removed are dropped quietly.
  const checklist = new Set(event.checklist.map((item) => item.id));
  const ticks = [...new Set(entry.ticks)].filter((id) => checklist.has(id));
  const comment = entry.comment.trim();
  if (comment.length > FEEDBACK_MAX_LENGTH) {
    return { error: `${event.name}: comments must be at most ${FEEDBACK_MAX_LENGTH} characters.` };
  }
  return { data: { scores, cleared, ticks, comment } };
}
