// One division of the master tally sheet (ROADMAP item 7): every judge's raw scores per category, the
// averaged points, the total and the rank, so a tabulator can check the result by hand and sign it.
import { judgeHasCategory, judgeHasDivision, judgeScores } from "@/lib/assignments";
import { formatNumber, NO_DIVISION } from "@/lib/output";
import { COMPULSORY, appliesToDivision } from "@/lib/sheet";

const cell = "border border-stone-300 px-1.5 py-0.5";
const head = `${cell} bg-stone-100 font-semibold text-stone-700`;

/** Rank text: "3" or "3 T" when still tied after the tie-breaks. */
function rankText(rank, tied) {
  return `${rank}${tied ? " T" : ""}`;
}

/**
 * Judges shown for a category in this division: those assigned to it here, plus anyone else who has
 * scores on file for it (shown with a dagger because they don't count).
 */
function judgesForCategory(judges, event, divisionId, rows, scoreIndex) {
  return judges.filter(
    (j) =>
      (judgeHasCategory(j, event) && judgeHasDivision(j, divisionId === NO_DIVISION ? null : divisionId)) ||
      rows.some((r) => event.criteria.some((c) => scoreIndex.get(`${r.contestant.id}:${c.id}`)?.has(j.id))),
  );
}

function JudgeCell({ judge, event, contestant, scoreIndex }) {
  const values = event.criteria.map((c) => scoreIndex.get(`${contestant.id}:${c.id}`)?.get(judge.id));
  const any = values.some((v) => v != null);
  const counts = judgeScores(judge, event, contestant);
  if (!any) return <td className={`${cell} text-center text-stone-400`}>{counts ? "—" : ""}</td>;
  // One value per line keeps the column as narrow as a single number.
  const text = values.map((v) => (v == null ? "—" : formatNumber(v))).join("\n");
  return counts ? (
    <td className={`${cell} whitespace-pre-line text-center tabular-nums`}>{text}</td>
  ) : (
    <td className={`${cell} whitespace-pre-line text-center tabular-nums text-stone-400`} title="Not counted: this judge isn't assigned here">
      {text}†
    </td>
  );
}

export function TallySection({ division, rows, events, judges, scoreIndex, optional, judgeNumber }) {
  const divisionId = division.id === NO_DIVISION ? null : division.id;
  const categories = events.filter((e) => e.kind === COMPULSORY && appliesToDivision(e, divisionId));
  const columns = categories.map((event) => ({
    event,
    judges: judgesForCategory(judges, event, division.id, rows, scoreIndex),
  }));

  return (
    <section>
      <h2 className="mb-1 font-display text-lg text-stone-900">
        {division.name} <span className="text-xs font-normal text-stone-500">· {rows.length} contestant{rows.length === 1 ? "" : "s"}</span>
      </h2>
      <div className="overflow-x-auto print:overflow-visible">
      {/* tally-table: compact print styles in globals.css. Totals sit right after the name so a very wide
          judge panel can only push judge detail off the page, never the result. */}
      <table className="tally-table w-full border-collapse text-left text-xs">
        <thead>
          <tr>
            <th rowSpan={2} className={head}>Rank</th>
            <th rowSpan={2} className={head}>No.</th>
            <th rowSpan={2} className={head}>Name</th>
            <th rowSpan={2} className={`${head} text-right`}>Total</th>
            <th rowSpan={2} className={`${head} text-right`}>%</th>
            <th rowSpan={2} className={`${head} text-right`}>Scored</th>
            {columns.map(({ event, judges: js }) => (
              <th key={event.id} colSpan={js.length + 1} className={`${head} text-center`}>
                {event.name} ({formatNumber(event.weight)}%)
                {event.criteria.length > 1 && (
                  <span className="block text-[10px] font-normal text-stone-500">{event.criteria.map((c) => c.name).join(" / ")}</span>
                )}
              </th>
            ))}
          </tr>
          <tr>
            {columns.flatMap(({ event, judges: js }) => [
              ...js.map((j) => (
                <th key={`${event.id}-${j.id}`} className={`${head} text-center font-medium`}>
                  J{judgeNumber.get(j.id)}
                </th>
              )),
              <th key={`${event.id}-pts`} className={`${head} text-center`}>Pts</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.contestant.id}>
              <td className={`${cell} whitespace-nowrap font-semibold tabular-nums`}>{rankText(row.rank, row.tied)}</td>
              <td className={`${cell} tabular-nums`}>{row.contestant.contestantNumber ?? ""}</td>
              <td className={cell}>
                {row.contestant.displayName}
                {row.tieBrokenBy && <span className="block text-[10px] text-stone-500">on {row.tieBrokenBy} tie-break</span>}
              </td>
              <td className={`${cell} text-right font-bold tabular-nums`}>
                {formatNumber(row.totalPoints)}
                <span className="font-normal text-stone-500"> / {formatNumber(row.totalPossible)}</span>
              </td>
              <td className={`${cell} text-right tabular-nums`}>{formatNumber(row.percent)}</td>
              <td className={`${cell} text-right tabular-nums ${row.completeness < 1 ? "text-amber-800" : ""}`}>
                {Math.floor(row.completeness * 100)}%
              </td>
              {columns.flatMap(({ event, judges: js }) => [
                ...js.map((j) => (
                  <JudgeCell key={`${event.id}-${j.id}`} judge={j} event={event} contestant={row.contestant} scoreIndex={scoreIndex} />
                )),
                <td key={`${event.id}-pts`} className={`${cell} bg-stone-50 text-right font-semibold tabular-nums`}>
                  {formatNumber(row.categories.find((c) => c.eventId === event.id)?.points)}
                </td>,
              ])}
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      {optional.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 print:grid-cols-3">
          {optional.map(({ event, list }) => (
            <table key={event.id} className="w-full border-collapse self-start text-left text-xs">
              <caption className="mb-0.5 text-left text-xs font-semibold text-stone-700">
                {event.name} <span className="font-normal text-stone-500">(optional event)</span>
              </caption>
              <thead>
                <tr>
                  <th className={head}>Rank</th>
                  <th className={head}>Name</th>
                  <th className={`${head} text-right`}>%</th>
                </tr>
              </thead>
              <tbody>
                {list.map((entry) => (
                  <tr key={entry.contestant.id}>
                    <td className={`${cell} whitespace-nowrap font-semibold tabular-nums`}>{rankText(entry.rank, entry.tied)}</td>
                    <td className={cell}>
                      {entry.contestant.contestantNumber != null ? `#${entry.contestant.contestantNumber} ` : ""}
                      {entry.contestant.displayName}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>{formatNumber(entry.percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      )}
    </section>
  );
}

/** Legend and sign-off lines printed under each division. */
export function TallyFooter({ dropHighLow, judges, judgeNumber }) {
  return (
    <footer className="mt-3 grid gap-1 text-[11px] leading-snug text-stone-600">
      {judges.length > 0 && (
        <p>
          Judges: {judges.map((j) => `J${judgeNumber.get(j.id)} ${j.name || "(no name)"}`).join(" · ")}
        </p>
      )}
      <p>
        Judge columns show each judge&apos;s raw scores (with several score items, one per line in the order
        listed under the category). — means a score is missing. † (grey) means the score is on file but doesn&apos;t
        count, because that judge isn&apos;t assigned to this contestant and category.
      </p>
      <p>
        Pts is the category&apos;s points: the averaged score as a share of the maximum (criteria weighted), × the category weight. Rank &quot;T&quot;
        means still tied after every tie-break; the director decides their order.
      </p>
      {dropHighLow && <p>Averages leave out each score&apos;s highest and lowest when 3+ judges scored it.</p>}
      <p className="mt-4 flex flex-wrap gap-x-10 gap-y-3 text-xs text-stone-800">
        <span>Tabulator ______________________</span>
        <span>Director ______________________</span>
        <span>Date ____________</span>
      </p>
    </footer>
  );
}
