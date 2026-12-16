// Results output (ROADMAP item 7): CSV export and emcee cards. Pure, so it can be unit tested; the
// pages and route handlers load the data (src/lib/results.js) and render or serialise what this returns.

import { judgeScores } from "./assignments.js";
import { contestantLabel } from "./audit.js";
import { COMPULSORY } from "./sheet.js";
import { awardEmptyReason } from "./tabulation.js";

export const NO_DIVISION = "none";

/** Results are final once judging is complete and the director has signed them off. */
export const resultsAreFinal = (pageant) => pageant.status === "COMPLETE" && Boolean(pageant.signedOffAt);
export const NO_DIVISION_NAME = "No division";
export const EMCEE_PLACES_DEFAULT = 3;
export const EMCEE_PLACES_MAX = 10;

// ---------------------------------------------------------------------------------------------- CSV

/**
 * One CSV field (RFC 4180). Text that a spreadsheet would run as a formula (starting with = + - @,
 * tab or carriage return) is prefixed with an apostrophe so a contestant name can't become a formula.
 * Numbers are written as they are, so negative numbers still work.
 */
export function csvCell(value) {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows (arrays of values) to CSV text with CRLF line endings and a BOM so Excel reads UTF-8. */
export function toCsv(rows) {
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A safe download filename: "Spring Sparkle 2026 results.csv" -> "spring-sparkle-2026-results.csv". */
export function csvFilename(pageantName, what) {
  const slug = `${pageantName ?? ""} ${what}`
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${slug || "results"}.csv`;
}

const nameOf = (c) => c.displayName || c.name || "";
const round = (value, places) => (value == null ? null : Math.round(value * 10 ** places) / 10 ** places);

/** Divisions in setup order, plus "No division" when anyone has none: [{ id, name }]. */
export function divisionList(divisions, rows) {
  const list = divisions.map((d) => ({ id: d.id, name: d.name }));
  if (rows.some((r) => !r.contestant.ageGroupId)) list.push({ id: NO_DIVISION, name: NO_DIVISION_NAME });
  return list;
}

/**
 * Results CSV: one row per contestant, by division (setup order) then rank.
 * Columns: Division, Rank, Tied, Number, Name, <points per compulsory category>, Total, Possible,
 * Percent, Scored (%), then <percent per optional event entered>.
 */
export function resultsCsv({ events, divisions, rows, groups }) {
  const compulsory = events.filter((e) => e.kind === COMPULSORY);
  const optional = events.filter((e) => e.kind !== COMPULSORY);
  const header = [
    "Division", "Rank", "Tied", "Number", "Name",
    ...compulsory.map((e) => `${e.name} (points of ${e.weight})`),
    "Total", "Possible", "Percent", "Scored (%)",
    ...optional.map((e) => `${e.name} (%)`),
  ];
  const out = [header];
  for (const division of divisionList(divisions, rows)) {
    for (const row of groups.get(division.id) ?? []) {
      const points = (e) => row.categories.find((c) => c.eventId === e.id)?.points ?? null;
      const optionalPct = (e) => row.optional.find((c) => c.eventId === e.id)?.percent ?? null;
      out.push([
        division.name, row.rank, Boolean(row.tied), row.contestant.contestantNumber ?? null, nameOf(row.contestant),
        ...compulsory.map(points),
        row.totalPoints, row.totalPossible, row.percent, Math.floor(row.completeness * 100),
        ...optional.map(optionalPct),
      ]);
    }
  }
  return out;
}

/**
 * Every individual score: Division, Number, Name, Category, Score item, Judge, Score, Counts.
 * "Counts" is no when the judge isn't (or is no longer) assigned to that contestant and category, so
 * the score is kept but left out of results. Ordered by stage order, category order, then judge.
 */
export function scoresCsv({ events, divisions, contestants, judges, scores }) {
  const divisionName = new Map(divisions.map((d) => [d.id, d.name]));
  const judgeIndex = new Map(judges.map((j, i) => [j.id, i]));
  const judgeLabel = (j, i) => `Judge ${i + 1}${j.name ? ` (${j.name})` : ""}`;
  const contestantIndex = new Map(contestants.map((c, i) => [c.id, i]));
  const criteria = new Map();
  events.forEach((e, ei) => e.criteria.forEach((c, ci) => criteria.set(c.id, { event: e, criterion: c, order: ei * 1000 + ci })));
  const byId = new Map(contestants.map((c) => [c.id, c]));

  const rows = scores
    .filter((s) => byId.has(s.contestantId) && criteria.has(s.criterionId) && judgeIndex.has(s.judgeId))
    .sort(
      (a, b) =>
        contestantIndex.get(a.contestantId) - contestantIndex.get(b.contestantId) ||
        criteria.get(a.criterionId).order - criteria.get(b.criterionId).order ||
        judgeIndex.get(a.judgeId) - judgeIndex.get(b.judgeId),
    )
    .map((s) => {
      const c = byId.get(s.contestantId);
      const { event, criterion } = criteria.get(s.criterionId);
      const i = judgeIndex.get(s.judgeId);
      const judge = judges[i];
      return [
        c.ageGroupId ? divisionName.get(c.ageGroupId) ?? "" : NO_DIVISION_NAME,
        c.contestantNumber ?? null,
        nameOf(c),
        event.name,
        criterion.name,
        judgeLabel(judge, i),
        s.value,
        judgeScores(judge, event, c),
      ];
    });
  return [["Division", "Number", "Name", "Category", "Score item", "Judge", "Score", "Counts"], ...rows];
}

// ------------------------------------------------------------------------------------- Emcee cards

export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/**
 * Lines for one card in the order the emcee reads them: the lowest place announced first, the winner
 * last. Contestants sharing a place are read together, in stage-number order.
 * entries: [{ contestant, rank, tied?, percent? }]
 */
function cardLines(entries, places) {
  return entries
    .filter((e) => e.rank <= places)
    .map((e) => ({
      place: e.rank,
      placeLabel: ordinal(e.rank),
      tied: Boolean(e.tied),
      contestant: e.contestant,
      label: contestantLabel(e.contestant),
      percent: e.percent ?? null,
      note: e.tieBrokenBy ? `Placed on ${e.tieBrokenBy} tie-break` : null,
    }))
    .sort((a, b) => b.place - a.place || (a.contestant.contestantNumber ?? 1e9) - (b.contestant.contestantNumber ?? 1e9));
}

/**
 * Cards for the emcee, in a sensible running order:
 *   1. each division's placings (setup order), then that division's optional events
 *   2. the awards, in the director's order (the top award is usually listed first on the Awards tab
 *      so exclusive awards skip its winner; the emcee can reorder the printed cards as needed)
 * Each card: { key, kind: "DIVISION"|"OPTIONAL"|"AWARD", title, subtitle, lines, provisional, empty,
 * emptyReason (why there's no one to announce, or null) }.
 * places: how many places to read for divisions and optional events (awards use their own places).
 */
export function emceeCards({ divisions, groups, optionalStandings, awards = [], places = EMCEE_PLACES_DEFAULT, rows = [] }) {
  const n = Math.max(1, Math.min(EMCEE_PLACES_MAX, Math.trunc(places) || EMCEE_PLACES_DEFAULT));
  const cards = [];
  const allRows = rows.length ? rows : [...groups.values()].flat();
  for (const division of divisionList(divisions, allRows)) {
    const ranked = groups.get(division.id) ?? [];
    if (!ranked.length) continue;
    // Nobody can place when no category counts here, or nobody has a score yet; everyone would "tie" on 0.
    const placeable = ranked.filter((r) => r.totalPossible > 0 && r.categories.some((c) => c.entered > 0));
    cards.push({
      key: `division-${division.id}`,
      kind: "DIVISION",
      title: division.name,
      subtitle: placeable.length ? `Top ${Math.min(n, ranked.length)} of ${ranked.length}` : `${ranked.length} registered`,
      lines: placeable.length ? cardLines(placeable, n) : [],
      provisional: ranked.some((r) => r.completeness < 1),
      empty: !placeable.length,
      emptyReason: placeable.length
        ? null
        : ranked.some((r) => r.totalPossible > 0)
          ? "No one scored yet."
          : "No category counts toward a total in this division.",
    });
    for (const standing of optionalStandings) {
      const list = standing.groups.get(division.id) ?? [];
      if (!list.length) continue;
      cards.push({
        key: `optional-${standing.event.id}-${division.id}`,
        kind: "OPTIONAL",
        title: `${standing.event.name} — ${division.name}`,
        subtitle: `Optional event · ${list.length} entered`,
        lines: cardLines(list.filter((r) => r.result.entered > 0), n),
        provisional: list.some((r) => r.result.entered < r.result.expected),
        empty: !list.some((r) => r.result.entered > 0),
        emptyReason: list.some((r) => r.result.entered > 0) ? null : "No one scored yet.",
      });
    }
  }
  for (const a of awards) {
    cards.push({
      key: `award-${a.award.id}`,
      kind: "AWARD",
      title: a.award.name,
      subtitle: a.event ? a.event.name : a.award.kind === "OVERALL" ? "Overall" : "Category deleted",
      lines: cardLines(
        a.winners.map((w) => ({ contestant: w.contestant, rank: w.place, tied: w.tied, percent: w.percent, tieBrokenBy: w.tieBrokenBy })),
        Number.POSITIVE_INFINITY,
      ),
      provisional: a.provisional,
      empty: a.winners.length === 0,
      emptyReason: awardEmptyReason(a),
    });
  }
  return cards;
}

/** Display numbers on printouts: up to 2 decimals, no trailing zeros. */
export const formatNumber = (value) => (value == null ? "—" : String(round(value, 2)));
