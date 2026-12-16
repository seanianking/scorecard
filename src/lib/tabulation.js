// Tie-breaks and awards (ROADMAP item 3). Pure, so the results page, the contestant view and tests agree.
//
// Tie-breaks: contestants with equal totals are compared on their result in each tie-break category in
// turn (higher wins). A contestant who wasn't scored in that category counts below anyone who was.
// Anyone still level after every tie-break shares the rank and is flagged `tied` so the director can
// decide.
//
// Awards are set up by the director, in order:
//  - OVERALL ranks contestants across the chosen divisions by their share of the possible total, so
//    divisions with different categories compare fairly ("High Point", "Grand Supreme").
//  - CATEGORY ranks contestants by their result in one category or optional event ("Best Talent").
//  - `places` is how many places to announce (ties can add more names).
//  - `exclusive` skips anyone already placed in an award listed above it.
// Contestants with no scores in what the award measures can't place.

import { roundTo } from "./scales.js";

export const OVERALL = "OVERALL";
export const CATEGORY = "CATEGORY";
export const AWARD_KINDS = [OVERALL, CATEGORY];
export const AWARD_PLACES_MAX = 10;

/** Results are compared to 9 decimal places so float noise never decides a placing. */
export const exactFraction = (value) => roundTo(value, 9);

/** A row's result in a category or optional event, or null when it doesn't have one. */
export function resultIn(row, eventId) {
  return row.categories?.find((c) => c.eventId === eventId) ?? row.optional?.find((c) => c.eventId === eventId) ?? null;
}

const tieBreakValue = (row, event) => {
  const result = resultIn(row, event.id);
  return result && result.entered > 0 ? exactFraction(result.fraction) : -1;
};

/**
 * Compares two rows (higher first). Returns { order, decidedBy } where decidedBy is the tie-break
 * event that separated equal primary values, or null.
 */
function compare(a, b, value, tieBreaks) {
  const diff = value(b) - value(a);
  if (diff !== 0) return { order: diff, decidedBy: null };
  for (const event of tieBreaks) {
    const d = tieBreakValue(b, event) - tieBreakValue(a, event);
    if (d !== 0) return { order: d, decidedBy: event };
  }
  return { order: 0, decidedBy: null };
}

/**
 * Sorts `list` best first and sets on each item:
 *   rank         1-based; items still level after the tie-breaks share it
 *   tied         true when the item shares its rank with another
 *   tieBrokenBy  name of the tie-break category that placed it apart from an equal total, or null
 * value(item) is the primary number (higher is better); tieBreaks are events in order.
 */
export function rankWithTieBreaks(list, value, tieBreaks = []) {
  list.sort((a, b) => compare(a, b, value, tieBreaks).order);
  list.forEach((item) => {
    item.tied = false;
    item.tieBrokenBy = null;
  });
  list.forEach((item, i) => {
    const prev = list[i - 1];
    const c = prev ? compare(prev, item, value, tieBreaks) : null;
    if (c && c.order === 0) {
      item.rank = prev.rank;
      item.tied = true;
      prev.tied = true;
    } else {
      item.rank = i + 1;
      if (c?.decidedBy) {
        item.tieBrokenBy = c.decidedBy.name;
        if (!prev.tieBrokenBy) prev.tieBrokenBy = c.decidedBy.name;
      }
    }
  });
  return list;
}

/** Parses Pageant.tieBreakEventIds (a JSON array of ids). Bad data gives []. */
export function parseTieBreaks(json) {
  try {
    const ids = JSON.parse(json ?? "[]");
    return Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === "string" && id))] : [];
  } catch {
    return [];
  }
}

const inScope = (award, row) =>
  award.allAgeGroups || (row.contestant.ageGroupId != null && (award.ageGroupIds ?? []).includes(row.contestant.ageGroupId));

/**
 * @param rows        computeResults rows
 * @param awards      [{ id, name, kind, eventId, allAgeGroups, ageGroupIds[], places, exclusive, sortOrder }]
 * @param events      categories (for tie-breaks and names)
 * @param tieBreakEventIds  the pageant's tie-break order
 * @returns [{ award, event, winners: [{ contestant, place, percent, tied, tieBrokenBy, row }], inScope, scored,
 *            candidates, provisional }] — inScope: contestants the award covers; scored: those with a score;
 *            candidates: those left after skipping earlier winners (exclusive).
 *          in award order. `provisional` is true while any contestant in the award's scope isn't fully
 *          scored, or (for an exclusive award) while any award above it is provisional.
 */
export function computeAwards({ rows, awards, events, tieBreakEventIds = [] }) {
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const tieBreaks = tieBreakEventIds.map((id) => eventsById.get(id)).filter(Boolean);
  const placed = new Set();
  // While an award above is provisional its winners may change, and so may who an exclusive award skips.
  let earlierProvisional = false;
  const ordered = [...awards].sort((a, b) => a.sortOrder - b.sortOrder || String(a.id).localeCompare(String(b.id)));

  return ordered.map((award) => {
    const event = award.kind === CATEGORY ? eventsById.get(award.eventId) ?? null : null;
    let candidates = [];
    let provisional = false;
    let inScopeCount = 0;
    if (award.kind === OVERALL) {
      const scoped = rows.filter((row) => inScope(award, row) && row.totalPossible > 0);
      provisional = scoped.some((row) => row.completeness < 1);
      inScopeCount = scoped.length;
      candidates = scoped
        .filter((row) => row.categories.some((c) => c.entered > 0))
        .map((row) => ({ row, contestant: row.contestant, fraction: row.overallFraction }));
    } else if (event) {
      candidates = rows
        .filter((row) => inScope(award, row))
        .map((row) => ({ row, result: resultIn(row, event.id) }))
        .filter(({ result }) => result);
      provisional = candidates.some(({ result }) => result.entered < result.expected);
      inScopeCount = candidates.length;
      candidates = candidates
        .filter(({ result }) => result.entered > 0)
        .map(({ row, result }) => ({
          row,
          contestant: row.contestant,
          fraction: result.fraction,
        }));
    }
    const eligible = candidates.filter((c) => !(award.exclusive && placed.has(c.contestant.id)));
    // Tie-breaks look at the underlying row, so give each candidate the row's results.
    const ranked = rankWithTieBreaks(
      eligible.map((c) => ({ ...c, categories: c.row.categories, optional: c.row.optional })),
      (c) => exactFraction(c.fraction),
      // A category award can't be tie-broken by its own category.
      tieBreaks.filter((e) => e.id !== event?.id),
    );
    const places = Math.max(1, Math.min(AWARD_PLACES_MAX, award.places ?? 1));
    const winners = ranked
      .filter((c) => c.rank <= places)
      .map((c) => ({
        contestant: c.contestant,
        row: c.row,
        place: c.rank,
        percent: roundTo(c.fraction * 100, 1),
        tied: c.tied,
        tieBrokenBy: c.tieBrokenBy,
      }));
    if (award.exclusive && earlierProvisional) provisional = true;
    earlierProvisional ||= provisional;
    for (const w of winners) placed.add(w.contestant.id);
    return {
      award,
      event,
      winners,
      inScope: inScopeCount,
      scored: candidates.length,
      candidates: eligible.length,
      provisional,
    };
  });
}

/** Why an award has no winners (shown on the Results page and emcee cards), or null when it has some. */
export function awardEmptyReason(result) {
  if (result.winners.length) return null;
  if (result.award.kind === CATEGORY && !result.event) return "Its category was deleted.";
  if (result.inScope === 0) return "No contestants are in this award's divisions.";
  if (result.scored > 0 && result.candidates === 0) return "Everyone eligible already placed in an award above.";
  return "No one scored yet.";
}
