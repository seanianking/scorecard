import "server-only";
import { db } from "./db";
import { computeResults } from "./scoring";
import { loadCategories, loadRoster } from "./sheet-store";

// Loads everything needed to score a pageant and runs the scoring engine (src/lib/scoring.js).
// Rows are in stage order; `groups` maps division id (or "none") to its ranked rows.
export async function loadResults(pageantId) {
  const [events, { divisions, contestants }, judgeCount, scores] = await Promise.all([
    loadCategories(pageantId),
    loadRoster(pageantId),
    db.judge.count({ where: { pageantId } }),
    db.score.findMany({
      where: { contestant: { pageantId } },
      select: { judgeId: true, contestantId: true, criterionId: true, value: true },
    }),
  ]);
  const { rows, groups, optionalStandings } = computeResults({ events, contestants, scores, judgeCount });
  return { events, ageGroups: divisions, divisions, rows, groups, optionalStandings, judgeCount };
}
