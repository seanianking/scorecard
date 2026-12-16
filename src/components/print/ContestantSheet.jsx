// One contestant's printed score sheet (ROADMAP item 7): placement, awards, and every category with
// each assigned judge's scores and the averages. Judges are numbered, never named, so the sheet can be
// handed to the contestant. Server component.
import { judgeScores } from "@/lib/assignments";
import { contestantLabel } from "@/lib/audit";
import { formatScore, scaleOf } from "@/lib/scales";
import { ordinal, placeLabel, droppedNote, DROP_HIGH_LOW_NOTE } from "@/components/results/awards";
import { PrintHeader } from "./PrintChrome";

const num = (value) => (value == null ? "—" : Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 }));

function TieNote({ tied, tieBrokenBy }) {
  if (tieBrokenBy) return <span className="text-xs text-stone-600"> (placed on {tieBrokenBy} tie-break)</span>;
  if (tied) return <span className="text-xs font-semibold text-amber-800"> (tied)</span>;
  return null;
}

function CategoryBlock({ result, event, contestant, judges, scoreOf, feedback, includeComments, standing }) {
  const assigned = judges.filter(({ judge }) => judgeScores(judge, event, contestant));
  const optional = result.points == null;
  const comments = includeComments ? feedback.filter((f) => f.eventId === event.id) : [];
  return (
    <section className="print-avoid-break rounded-md border border-stone-300 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-stone-900">
          {event.name}
          {optional && <span className="ml-1 text-xs font-normal text-stone-500">(optional event)</span>}
        </h3>
        <p className="text-sm tabular-nums text-stone-700">
          {optional ? (
            <>
              {num(result.percent)}%
              {standing && (
                <span className="text-stone-500">
                  {" · "}
                  {ordinal(standing.rank)} of {standing.of}
                  <TieNote tied={standing.tied} />
                </span>
              )}
            </>
          ) : (
            <>
              Weight {num(result.weight)}% · <span className="font-semibold">{num(result.points)}</span> of {num(result.weight)} points
            </>
          )}
        </p>
      </div>

      {event.criteria.length === 0 ? (
        <p className="mt-1 text-sm text-stone-500">Nothing to score in this category.</p>
      ) : assigned.length === 0 ? (
        <p className="mt-1 text-sm text-stone-500">No judges are assigned to this category.</p>
      ) : (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-500">
            <tr className="border-b border-stone-200">
              <th className="py-1 pr-3 font-medium">Score</th>
              {assigned.map(({ judge, number }) => (
                <th key={judge.id} className="px-2 py-1 text-right font-medium">
                  Judge {number}
                </th>
              ))}
              <th className="py-1 pl-3 text-right font-medium">Average</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {event.criteria.map((c) => {
              const summary = result.criteria.find((x) => x.criterionId === c.id);
              const note = droppedNote(summary);
              return (
                <tr key={c.id}>
                  <td className="py-1 pr-3 text-stone-800">
                    {c.name} <span className="text-xs text-stone-400">/{c.maxScore}</span>
                  </td>
                  {assigned.map(({ judge }) => {
                    const value = scoreOf(judge.id, c.id);
                    return (
                      <td key={judge.id} className="px-2 py-1 text-right tabular-nums">
                        {value == null ? <span className="text-stone-400">—</span> : formatScore(value, scaleOf(c))}
                      </td>
                    );
                  })}
                  <td className="py-1 pl-3 text-right font-semibold tabular-nums">
                    {num(summary?.average)}
                    {note && <span className="block text-xs font-normal text-stone-500">{note}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {comments.length > 0 && (
        <div className="mt-2 grid gap-1.5">
          {comments.map((f) => (
            <blockquote key={f.id} className="border-l-2 border-plum-300 pl-3 text-sm">
              <p className="whitespace-pre-wrap text-stone-800">{f.comment}</p>
              <footer className="text-xs text-stone-500">Judge {f.judgeNumber}</footer>
            </blockquote>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * pageant; row (loadResults row); divisionName; divisionSize (contestants ranked in the division);
 * events (loadCategories); judges [{ judge, number }] in loadJudges order; scoreOf(judgeId, criterionId)
 * for this contestant; feedback [{ id, eventId, comment, judgeNumber }] for this contestant, sorted;
 * placements (awardsFor); optionalStanding(eventId) -> { rank, of, tied } | null; includeComments;
 * dropHighLow; pageBreak.
 */
export function ContestantSheet({
  pageant,
  row,
  divisionName,
  divisionSize,
  events,
  judges,
  scoreOf,
  feedback,
  placements,
  optionalStanding,
  includeComments,
  dropHighLow,
  pageBreak,
}) {
  const { contestant } = row;
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const results = [...row.categories, ...row.optional].filter((r) => eventsById.has(r.eventId));
  const provisional = row.completeness < 1;

  return (
    <section className={`mb-10 print:mb-0 ${pageBreak ? "print-page-break" : ""}`}>
      <PrintHeader
        pageant={pageant}
        title={`Score sheet — ${contestantLabel(contestant) || "Unnamed contestant"}`}
        subtitle={divisionName}
      />

      <div className="print-avoid-break mb-4 grid gap-3 rounded-md border border-stone-300 p-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Placement</p>
          {row.totalPossible > 0 ? (
            <>
              <p className="text-stone-900">
                <span className="font-display text-2xl">{ordinal(row.rank)}</span> of {divisionSize} in {divisionName}
                <TieNote tied={row.tied} tieBrokenBy={row.tieBrokenBy} />
              </p>
              <p className="tabular-nums text-stone-700">
                {num(row.totalPoints)} of {num(row.totalPossible)} points ({num(row.percent)}%)
              </p>
              {provisional && (
                <p className="text-xs font-semibold text-amber-800">
                  Provisional: {Math.floor(row.completeness * 100)}% of scores entered.
                </p>
              )}
            </>
          ) : (
            <p className="text-stone-600">No categories count toward a total in this division.</p>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Awards</p>
          {placements.length ? (
            <ul className="grid gap-0.5">
              {placements.map(({ award, winner, provisional: awardProvisional }) => (
                <li key={award.id} className="text-stone-900">
                  <span className="font-semibold">{placeLabel(winner.place, winner.tied)}</span> — {award.name}
                  {winner.tieBrokenBy && <span className="text-xs text-stone-600"> (placed on {winner.tieBrokenBy} tie-break)</span>}
                  {awardProvisional && <span className="text-xs text-amber-800"> (provisional)</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-stone-600">None</p>
          )}
        </div>
      </div>

      {results.length === 0 ? (
        <p className="text-sm text-stone-600">No categories apply to this contestant.</p>
      ) : (
        <div className="grid gap-3">
          {results.map((result) => (
            <CategoryBlock
              key={result.eventId}
              result={result}
              event={eventsById.get(result.eventId)}
              contestant={contestant}
              judges={judges}
              scoreOf={scoreOf}
              feedback={feedback}
              includeComments={includeComments}
              standing={result.points == null ? optionalStanding(result.eventId) : null}
            />
          ))}
        </div>
      )}

      {dropHighLow && <p className="mt-3 text-xs text-stone-500">{DROP_HIGH_LOW_NOTE}</p>}
    </section>
  );
}
