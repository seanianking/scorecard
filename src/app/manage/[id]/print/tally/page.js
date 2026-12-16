import { requireDirector } from "@/lib/access";
import { db } from "@/lib/db";
import { loadResults } from "@/lib/results";
import { divisionList } from "@/lib/output";
import { PrintHeader, PrintToolbar } from "@/components/print/PrintChrome";
import { TallyFooter, TallySection } from "@/components/print/TallySection";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Master tally sheet" };

export default async function TallySheetPage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const [{ events, divisions, rows, groups, optionalStandings, judges, dropHighLow, tieBreakEventIds }, scores] = await Promise.all([
    loadResults(id),
    db.score.findMany({
      where: { contestant: { pageantId: id } },
      select: { judgeId: true, contestantId: true, criterionId: true, value: true },
    }),
  ]);

  // "contestantId:criterionId" -> judgeId -> value
  const scoreIndex = new Map();
  for (const s of scores) {
    const key = `${s.contestantId}:${s.criterionId}`;
    if (!scoreIndex.has(key)) scoreIndex.set(key, new Map());
    scoreIndex.get(key).set(s.judgeId, s.value);
  }
  const judgeNumber = new Map(judges.map((j, i) => [j.id, i + 1]));

  const eventNames = new Map(events.map((e) => [e.id, e.name]));
  const tieBreakNames = tieBreakEventIds.map((eid) => eventNames.get(eid)).filter(Boolean);
  const subtitle = [
    dropHighLow ? "High and low scores dropped" : null,
    tieBreakNames.length ? `Tie-breaks: ${tieBreakNames.join(", then ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const sections = divisionList(divisions, rows)
    .map((division) => ({
      division,
      rows: groups.get(division.id) ?? [],
      optional: optionalStandings
        .map(({ event, groups: byDivision }) => ({ event, list: byDivision.get(division.id) ?? [] }))
        .filter((o) => o.list.length),
    }))
    .filter((s) => s.rows.length);

  return (
    <div>
      <style>{"@media print { @page { size: landscape; } }"}</style>
      <PrintToolbar backHref={`/manage/${id}/output`} />
      <PrintHeader pageant={pageant} title="Master tally sheet" subtitle={subtitle || undefined} />

      {sections.length === 0 ? (
        <EmptyState title="Nothing to tally yet">The tally sheet fills in once contestants are registered.</EmptyState>
      ) : (
        sections.map((s, i) => (
          <div key={s.division.id} className={i < sections.length - 1 ? "print-page-break mb-10" : ""}>
            <TallySection
              division={s.division}
              rows={s.rows}
              events={events}
              judges={judges}
              scoreIndex={scoreIndex}
              optional={s.optional}
              judgeNumber={judgeNumber}
            />
            <TallyFooter dropHighLow={dropHighLow} judges={judges} judgeNumber={judgeNumber} />
          </div>
        ))
      )}
    </div>
  );
}
