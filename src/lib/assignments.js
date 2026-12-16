// Which contestants and categories each judge scores (ROADMAP item 5), and whether a judge's sheet is
// complete enough to submit (ROADMAP item 4). Pure, so the server, the sheet and tests agree.
//
// judge      { id, allDivisions, allCategories, ageGroupIds: string[], eventIds: string[] }
// event      see src/lib/sheet.js
// contestant { id, ageGroupId, enteredEventIds }
// sections   Map or object of sectionKey -> { scores: { [criterionId]: number | null } }

import { scoresContestantIn } from "./sheet.js";
import { sectionKey } from "./sheet-sync.js";

/** The judge is assigned to this category (regardless of contestant). */
export function judgeHasCategory(judge, event) {
  return Boolean(judge.allCategories || judge.eventIds?.includes(event.id));
}

/** The judge is assigned to this division. A contestant with no division is only judged by "all divisions" judges. */
export function judgeHasDivision(judge, ageGroupId) {
  return Boolean(judge.allDivisions || (ageGroupId && judge.ageGroupIds?.includes(ageGroupId)));
}

/** True when this judge scores this contestant in this category. */
export function judgeScores(judge, event, contestant) {
  return judgeHasCategory(judge, event) && judgeHasDivision(judge, contestant.ageGroupId) && scoresContestantIn(event, contestant);
}

/** Every (contestant, event) pair this judge scores, in stage order then setup order. */
export function judgeSections(judge, events, contestants) {
  const out = [];
  for (const contestant of contestants) {
    for (const event of events) if (judgeScores(judge, event, contestant)) out.push({ contestant, event });
  }
  return out;
}

/** Plain-English summary, e.g. "All divisions · Interview, Talent". */
export function describeAssignment(judge, divisions, events) {
  const names = (ids, list) => list.filter((x) => ids.includes(x.id)).map((x) => x.name);
  const div = judge.allDivisions ? "All divisions" : names(judge.ageGroupIds ?? [], divisions).join(", ") || "No divisions";
  const cat = judge.allCategories ? "All categories" : names(judge.eventIds ?? [], events).join(", ") || "No categories";
  return `${div} · ${cat}`;
}

const scoresOf = (sections, key) => (sections instanceof Map ? sections.get(key) : sections?.[key])?.scores ?? {};

/**
 * The sections this judge still has to finish: [{ contestant, event, missing: criterion[] }].
 * Empty means the sheet can be submitted. Categories with no criteria have nothing to score.
 */
export function missingScores(judge, events, contestants, sections) {
  const missing = [];
  for (const { contestant, event } of judgeSections(judge, events, contestants)) {
    const scores = scoresOf(sections, sectionKey(contestant.id, event.id));
    const gaps = event.criteria.filter((c) => scores[c.id] == null);
    if (gaps.length) missing.push({ contestant, event, missing: gaps });
  }
  return missing;
}

/** { done, total } criteria scored for this judge across their assigned sections. */
export function judgeProgress(judge, events, contestants, sections) {
  let done = 0;
  let total = 0;
  for (const { contestant, event } of judgeSections(judge, events, contestants)) {
    const scores = scoresOf(sections, sectionKey(contestant.id, event.id));
    total += event.criteria.length;
    done += event.criteria.filter((c) => scores[c.id] != null).length;
  }
  return { done, total };
}

/** How many judges are assigned to score this contestant in this category. */
export function judgesFor(judges, event, contestant) {
  return judges.filter((j) => judgeScores(j, event, contestant)).length;
}
