// Plain-English descriptions of awards and results settings, shared by the Awards tab and the
// change log entries written by src/app/actions/awards.js. No server-only or client-only imports.

import { OVERALL } from "@/lib/tabulation";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "All divisions", "Teen Miss, Miss" or "No divisions". */
export function divisionNames(award, divisions) {
  if (award.allAgeGroups) return "All divisions";
  const ids = new Set(award.ageGroupIds ?? []);
  const names = divisions.filter((d) => ids.has(d.id)).map((d) => d.name);
  return names.length ? names.join(", ") : "No divisions";
}

/** What the award measures: "Overall" or the category's name. */
export function awardMeasure(award, events) {
  if (award.kind === OVERALL) return "Overall";
  return events.find((e) => e.id === award.eventId)?.name ?? "A deleted category";
}

/**
 * One line describing an award.
 *   log:   "Overall · All divisions · 3 places · exclusive"           (change log)
 *   plain: "Highest total · All divisions · Top 3 · Skips anyone placed above"  (Awards tab)
 */
export function describeAward(award, { events, divisions }, { plain = false } = {}) {
  const measure = awardMeasure(award, events);
  const parts = plain
    ? [
        award.kind === OVERALL ? "Highest total" : `Best in ${measure}`,
        divisionNames(award, divisions),
        award.places === 1 ? "Winner only" : `Top ${award.places}`,
        award.exclusive ? "Skips anyone placed in an award above" : null,
      ]
    : [measure, divisionNames(award, divisions), plural(award.places, "place"), award.exclusive ? "exclusive" : null];
  return parts.filter(Boolean).join(" · ");
}

export const describeDropHighLow = (on) => `Drop high and low: ${on ? "on" : "off"}`;

/** "Tie-breaks: Talent, Interview" or "Tie-breaks: none". */
export function describeTieBreaks(ids, events) {
  const names = ids.map((id) => events.find((e) => e.id === id)?.name).filter(Boolean);
  return `Tie-breaks: ${names.length ? names.join(", ") : "none"}`;
}
