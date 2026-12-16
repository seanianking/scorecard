import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { contestantLabel } from "@/lib/audit";
import { loadResults } from "@/lib/results";
import { NO_DIVISION, NO_DIVISION_NAME } from "@/lib/output";
import { PrintToolbar } from "@/components/print/PrintChrome";
import { ContestantSheet } from "@/components/print/ContestantSheet";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Contestant score sheets" };

// /manage/[id]/print/contestants?contestant=<id>&comments=0|1 — one contestant's sheet, or every
// registered contestant's, one per page. Judges appear as numbers only, so sheets can go to contestants.
export default async function ContestantSheetsPrint({ params, searchParams }) {
  const { id } = await params;
  const { contestant: contestantParam, comments: commentsParam } = await searchParams;
  const { pageant } = await requireDirector(id);
  const includeComments = commentsParam !== "0";

  const { events, divisions, rows, groups, optionalStandings, judges, awards, dropHighLow } = await loadResults(id);

  // Query params are untrusted: the contestant must be registered in this pageant.
  let selected = rows;
  if (contestantParam !== undefined && contestantParam !== "") {
    if (typeof contestantParam !== "string") notFound();
    selected = rows.filter((r) => r.contestant.id === contestantParam);
    if (!selected.length) notFound();
  }
  const ids = selected.map((r) => r.contestant.id);

  const [scores, feedback] = await Promise.all([
    ids.length
      ? db.score.findMany({
          where: { contestant: { pageantId: id }, contestantId: { in: ids } },
          select: { judgeId: true, contestantId: true, criterionId: true, value: true },
        })
      : [],
    includeComments && ids.length
      ? db.feedback.findMany({
          // Empty comments are sync records, not feedback.
          where: { contestant: { pageantId: id }, contestantId: { in: ids }, comment: { not: "" } },
          select: { id: true, judgeId: true, contestantId: true, eventId: true, comment: true },
        })
      : [],
  ]);

  const numbered = judges.map((judge, i) => ({ judge, number: i + 1 }));
  const judgeNumber = new Map(numbered.map(({ judge, number }) => [judge.id, number]));
  const scoreMap = new Map(scores.map((s) => [`${s.contestantId}:${s.judgeId}:${s.criterionId}`, s.value]));
  const feedbackBy = new Map();
  for (const f of feedback) {
    if (!f.comment.trim() || !judgeNumber.has(f.judgeId)) continue;
    if (!feedbackBy.has(f.contestantId)) feedbackBy.set(f.contestantId, []);
    // No judge names: contestants see "Judge 2", never who it was.
    feedbackBy.get(f.contestantId).push({ id: f.id, eventId: f.eventId, comment: f.comment, judgeNumber: judgeNumber.get(f.judgeId) });
  }
  for (const list of feedbackBy.values()) list.sort((a, b) => a.judgeNumber - b.judgeNumber);

  const divisionName = new Map(divisions.map((d) => [d.id, d.name]));
  const nameOfDivision = (ageGroupId) => (ageGroupId ? divisionName.get(ageGroupId) ?? NO_DIVISION_NAME : NO_DIVISION_NAME);

  const optionalStandingFor = (contestant) => (eventId) => {
    const standing = optionalStandings.find((s) => s.event.id === eventId);
    const list = standing?.groups.get(contestant.ageGroupId ?? NO_DIVISION) ?? [];
    const mine = list.find((x) => x.contestant.id === contestant.id);
    return mine ? { rank: mine.rank, of: list.length, tied: Boolean(mine.tied) } : null;
  };

  const placementsFor = (contestantId) =>
    awards.flatMap((a) => {
      const winner = a.winners.find((w) => w.contestant.id === contestantId);
      return winner ? [{ award: a.award, event: a.event, winner, provisional: a.provisional }] : [];
    });

  return (
    <div>
      <PrintToolbar backHref={`/manage/${id}/output`}>
        {rows.length > 0 && (
          <form method="get" className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-stone-700">
              Contestant
              <select
                name="contestant"
                defaultValue={typeof contestantParam === "string" ? contestantParam : ""}
                className="min-h-11 max-w-56 rounded-md border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Everyone</option>
                {rows.map((r) => (
                  <option key={r.contestant.id} value={r.contestant.id}>
                    {contestantLabel(r.contestant) || "Unnamed contestant"}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-stone-700">
              Comments
              <select
                name="comments"
                defaultValue={includeComments ? "1" : "0"}
                className="min-h-11 rounded-md border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="1">Include</option>
                <option value="0">Leave out</option>
              </select>
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              Show
            </button>
          </form>
        )}
      </PrintToolbar>

      {selected.length === 0 ? (
        <EmptyState title="No registered contestants yet">Score sheets appear here once contestants are registered.</EmptyState>
      ) : (
        selected.map((row, i) => {
          const { contestant } = row;
          const cid = contestant.id;
          return (
            <ContestantSheet
              key={cid}
              pageant={pageant}
              row={row}
              divisionName={nameOfDivision(contestant.ageGroupId)}
              divisionSize={(groups.get(contestant.ageGroupId ?? NO_DIVISION) ?? []).length}
              events={events}
              judges={numbered}
              scoreOf={(judgeId, criterionId) => scoreMap.get(`${cid}:${judgeId}:${criterionId}`) ?? null}
              feedback={feedbackBy.get(cid) ?? []}
              placements={placementsFor(cid)}
              optionalStanding={optionalStandingFor(contestant)}
              includeComments={includeComments}
              dropHighLow={dropHighLow}
              pageBreak={i < selected.length - 1}
            />
          );
        })
      )}
    </div>
  );
}
