import { csvExport } from "@/components/output/csv-export";
import { db } from "@/lib/db";
import { scoresCsv } from "@/lib/output";
import { loadCategories, loadJudges, loadRoster } from "@/lib/sheet-store";

export const dynamic = "force-dynamic";

/** Every individual score: one row per judge's score on one score item. */
export function GET(_request, { params }) {
  return csvExport(params, {
    what: "scores",
    subject: "Scores CSV",
    build: async (pageantId) => {
      const [events, { divisions, contestants }, judges, scores] = await Promise.all([
        loadCategories(pageantId),
        loadRoster(pageantId),
        loadJudges(pageantId),
        db.score.findMany({
          where: { contestant: { pageantId } },
          select: { judgeId: true, contestantId: true, criterionId: true, value: true },
        }),
      ]);
      return scoresCsv({ events, divisions, contestants, judges, scores });
    },
  });
}
