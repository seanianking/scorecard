import "server-only";
import { db } from "./db";
import { computeResults } from "./scoring";
import { computeAwards, parseTieBreaks } from "./tabulation";
import { loadCategories, loadJudges, loadRoster } from "./sheet-store";

// Loads everything needed to score a pageant and runs the scoring engine (src/lib/scoring.js).
// Rows are in stage order; `groups` maps division id (or "none") to its ranked rows. Also applies the
// pageant's drop-high/low and tie-break settings and works out its awards (src/lib/tabulation.js).
export async function loadResults(pageantId) {
  const [pageant, awardRows, events, { divisions, contestants }, judges, scores] = await Promise.all([
    db.pageant.findUnique({ where: { id: pageantId }, select: { dropHighLow: true, tieBreakEventIds: true } }),
    db.award.findMany({
      where: { pageantId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: { ageGroups: { select: { ageGroupId: true } } },
    }),
    loadCategories(pageantId),
    loadRoster(pageantId),
    loadJudges(pageantId),
    db.score.findMany({
      where: { contestant: { pageantId } },
      select: { judgeId: true, contestantId: true, criterionId: true, value: true },
    }),
  ]);
  const judgeCount = judges.length;
  const dropHighLow = Boolean(pageant?.dropHighLow);
  // Only categories that still exist count as tie-breaks.
  const tieBreakEventIds = parseTieBreaks(pageant?.tieBreakEventIds).filter((id) => events.some((e) => e.id === id));
  const { rows, groups, optionalStandings } = computeResults({ events, contestants, scores, judges, dropHighLow, tieBreakEventIds });
  const awards = awardRows.map(({ ageGroups, ...a }) => ({ ...a, ageGroupIds: ageGroups.map((g) => g.ageGroupId) }));
  const awardResults = computeAwards({ rows, awards, events, tieBreakEventIds });
  return {
    events,
    ageGroups: divisions,
    divisions,
    rows,
    groups,
    optionalStandings,
    judgeCount,
    judges,
    dropHighLow,
    tieBreakEventIds,
    awards: awardResults,
  };
}
