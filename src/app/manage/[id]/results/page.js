import Link from "next/link";
import { requireStaff } from "@/lib/access";
import { formatAgeRange } from "@/lib/age";
import { loadResults } from "@/lib/results";
import { photoUrl } from "@/lib/photos";
import { COMPULSORY, appliesToDivision } from "@/lib/sheet";
import { setResultsPublished } from "@/app/actions/pageants";
import ContestantPhoto from "@/components/ContestantPhoto";
import { PublishControl } from "@/components/manage/OverviewControls";
import { AwardsPanel, DROP_HIGH_LOW_NOTE, TieMarks } from "@/components/results/awards";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Results" };

const NO_DIVISION = "none";

const num = (value) => Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Completeness({ value }) {
  const pct = Math.floor(value * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-stone-200">
        <div className={`h-full ${value >= 1 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-stone-500">{pct}%</span>
      {value < 1 && <Badge tone="amber">Provisional</Badge>}
    </div>
  );
}

function OutOfRange({ count }) {
  if (!count) return null;
  return (
    <Badge tone="red">
      {count} {count === 1 ? "score" : "scores"} outside the range
    </Badge>
  );
}

function Rank({ rank }) {
  return rank <= 3 ? (
    <Badge tone={rank === 1 ? "plum" : "neutral"}>#{rank}</Badge>
  ) : (
    <span className="pl-2 text-stone-500">#{rank}</span>
  );
}

/** Links to the contestant's page for the director; plain text for a tabulator (that page is director-only). */
function ContestantCell({ pageantId, contestant, linked }) {
  const inner = (
    <>
      {/* The photo route serves directors, judges and the contestant only, so tabulators see initials. */}
      <ContestantPhoto url={linked ? photoUrl(contestant) : null} name={contestant.displayName} size="sm" />
      <span>
        {contestant.contestantNumber != null && <span className="mr-1.5 text-stone-400">{contestant.contestantNumber}</span>}
        {contestant.displayName || "Unnamed contestant"}
      </span>
    </>
  );
  if (!linked) return <div className="flex min-h-11 items-center gap-3 font-medium text-stone-900">{inner}</div>;
  return (
    <Link
      href={`/manage/${pageantId}/contestants/${contestant.id}`}
      className="flex min-h-11 items-center gap-3 font-medium text-plum-800 hover:underline"
    >
      {inner}
    </Link>
  );
}

/** Divisions in setup order, then "No division"; each with its title and the entries in `byDivision`. */
function divisionSections(divisions, byDivision) {
  const known = new Set(divisions.map((d) => d.id));
  const orphans = [...byDivision.entries()].filter(([key]) => key !== NO_DIVISION && !known.has(key)).flatMap(([, list]) => list);
  return [
    ...divisions.map((d) => {
      const range = formatAgeRange(d);
      return { key: d.id, division: d, title: range ? `${d.name} (${range})` : d.name, list: byDivision.get(d.id) ?? [] };
    }),
    { key: NO_DIVISION, division: null, title: "No division", list: [...(byDivision.get(NO_DIVISION) ?? []), ...orphans] },
  ].filter((s) => s.list.length);
}

export default async function ResultsPage({ params }) {
  const { id } = await params;
  const { pageant, role } = await requireStaff(id);
  // Tabulators see the same results, without the director's controls (the actions refuse them anyway).
  const isDirector = role === "DIRECTOR";
  const { events, divisions, groups, rows, optionalStandings, judgeCount, dropHighLow, tieBreakEventIds, awards } = await loadResults(id);
  const eventNames = new Map(events.map((e) => [e.id, e.name]));
  const tieBreakNames = tieBreakEventIds.map((eid) => eventNames.get(eid)).filter(Boolean);
  const compulsory = events.filter((e) => e.kind === COMPULSORY);

  const publish =
    pageant.status === "COMPLETE" && isDirector ? (
      <Panel title="Share with contestants">
        <div className="flex flex-wrap items-center gap-3">
          <PublishControl published={pageant.resultsPublished} signedOff={Boolean(pageant.signedOffAt)} action={setResultsPublished.bind(null, id)} />
          {pageant.resultsPublished && <Badge tone="green">Results visible to contestants</Badge>}
        </div>
      </Panel>
    ) : null;

  if (!rows.length) {
    return (
      <div className="grid gap-6">
        {publish}
        <EmptyState title="No registered contestants yet">Results appear here as judges enter scores.</EmptyState>
      </div>
    );
  }

  const sections = divisionSections(divisions, groups);
  const incomplete = rows.some((r) => r.completeness < 1);
  const outOfRange = rows.reduce((sum, r) => sum + r.outOfRange + r.optional.reduce((s, o) => s + o.outOfRange, 0), 0);

  return (
    <div className="grid gap-6">
      {pageant.status !== "COMPLETE" && (
        <Notice tone="amber">
          These results are provisional. Scoring is {pageant.status === "JUDGING" ? "still in progress" : "not open yet"}.
        </Notice>
      )}
      {pageant.status === "COMPLETE" && incomplete && (
        <Notice tone="amber">
          Some contestants are missing scores from {judgeCount === 1 ? "the judge" : "one or more judges"}. Their
          averages use only the judges who scored them (a score no judge gave counts as zero), so their totals are
          marked provisional.
        </Notice>
      )}
      {judgeCount === 0 && <Notice tone="amber">No judges have been invited yet, so nothing has been scored.</Notice>}
      {outOfRange > 0 && (
        <Notice tone="red">
          {plural(outOfRange, "score")} {outOfRange === 1 ? "doesn't" : "don't"} fit the current score range because a
          range was changed after scoring. Those judges will see a note on their sheet asking them to score again.
        </Notice>
      )}
      {publish}

      {(dropHighLow || tieBreakNames.length > 0) && (
        <Notice>
          {dropHighLow && <p>{DROP_HIGH_LOW_NOTE}</p>}
          {tieBreakNames.length > 0 && (
            <p>
              Equal totals are separated by {tieBreakNames.length === 1 ? "the" : "these"} tie-break
              {tieBreakNames.length === 1 ? "" : "s, in order"}: {tieBreakNames.join(", then ")}.
            </p>
          )}
        </Notice>
      )}

      <AwardsPanel pageantId={id} awards={awards} divisions={divisions} canManage={isDirector} />

      {compulsory.length === 0 && (
        <Notice tone="amber">
          There are no categories yet, so there are no totals to rank.{" "}
          {isDirector && (
            <Link href={`/manage/${id}/events`} className="underline">
              Set up categories
            </Link>
          )}
        </Notice>
      )}

      {sections.map((section) => (
        <Panel key={section.key} title={section.title} description={plural(section.list.length, "contestant")}>
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Rank</th>
                  <th className="px-3 py-2 font-medium">Contestant</th>
                  <th className="px-3 py-2 font-medium">Total</th>
                  <th className="px-3 py-2 font-medium">%</th>
                  {compulsory.map((e) => (
                    <th key={e.id} className="px-3 py-2 font-medium">
                      {e.name} ({num(e.weight)}%)
                    </th>
                  ))}
                  <th className="px-5 py-2 font-medium">Scored</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {section.list.map((r) => {
                  const byEvent = new Map(r.categories.map((c) => [c.eventId, c]));
                  return (
                    <tr key={r.contestant.id} className="hover:bg-stone-50">
                      <td className="px-5 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <Rank rank={r.rank} />
                          <TieMarks tied={r.tied} tieBrokenBy={r.tieBrokenBy} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <ContestantCell pageantId={id} contestant={r.contestant} linked={isDirector} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">
                        {num(r.totalPoints)} <span className="text-xs font-normal text-stone-500">of {num(r.totalPossible)}</span>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{num(r.percent)}%</td>
                      {compulsory.map((e) => {
                        const c = byEvent.get(e.id);
                        return (
                          <td key={e.id} className="px-3 py-2 tabular-nums">
                            {c ? (
                              <span className="flex items-center gap-1.5">
                                {num(c.points)}
                                {c.outOfRange > 0 && (
                                  <span className="font-bold text-red-700" title={`${plural(c.outOfRange, "score")} outside the range`}>
                                    <span aria-hidden="true">!</span>
                                    <span className="sr-only">{plural(c.outOfRange, "score")} outside the range</span>
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-stone-400" title={`${e.name} isn't part of this division`}>
                                —
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-5 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <Completeness value={r.completeness} />
                          <OutOfRange count={r.outOfRange} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {section.division && compulsory.some((e) => !appliesToDivision(e, section.division.id)) && (
            <p className="mt-3 text-xs text-stone-500">— means the category isn't part of this division.</p>
          )}
          {section.list.some((r) => r.tied) && (
            <p className="mt-3 text-xs text-amber-800">
              Tied: these contestants are still level after {tieBreakNames.length ? "every tie-break" : "their totals (no tie-breaks are set)"}.
              {isDirector ? "You decide" : "The director decides"} their order.
            </p>
          )}
        </Panel>
      ))}

      {optionalStandings.length > 0 && (
        <div className="grid gap-4">
          <div>
            <h2 className="font-display text-2xl text-stone-900">Optional events</h2>
            <p className="text-sm text-stone-600">Ranked separately among the contestants who entered. They don't count toward the totals above.</p>
          </div>
          {optionalStandings.map(({ event, groups: byDivision }) => {
            const eventSections = divisionSections(divisions, byDivision);
            return (
              <Panel key={event.id} title={event.name} description={plural(eventSections.reduce((n, s) => n + s.list.length, 0), "entrant")}>
                {eventSections.length === 0 ? (
                  <p className="text-sm text-stone-500">Nobody has entered this event yet.</p>
                ) : (
                  <div className="grid gap-5">
                    {eventSections.map((section) => (
                      <div key={section.key}>
                        <h3 className="text-sm font-semibold text-stone-700">{section.title}</h3>
                        <div className="-mx-5 overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="text-xs uppercase tracking-wide text-stone-500">
                              <tr>
                                <th className="px-5 py-2 font-medium">Rank</th>
                                <th className="px-3 py-2 font-medium">Contestant</th>
                                <th className="px-3 py-2 font-medium">%</th>
                                <th className="px-5 py-2 font-medium">Scored</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {section.list.map((entry) => (
                                <tr key={entry.contestant.id} className="hover:bg-stone-50">
                                  <td className="px-5 py-2">
                                    <div className="flex flex-col items-start gap-1">
                                      <Rank rank={entry.rank} />
                                      <TieMarks tied={entry.tied} />
                                    </div>
                                  </td>
                                  <td className="px-3 py-2">
                                    <ContestantCell pageantId={id} contestant={entry.contestant} linked={isDirector} />
                                  </td>
                                  <td className="px-3 py-2 font-semibold tabular-nums">{num(entry.percent)}%</td>
                                  <td className="px-5 py-2">
                                    <div className="flex flex-col items-start gap-1">
                                      <Completeness
                                        value={entry.result.expected ? Math.min(1, entry.result.entered / entry.result.expected) : 0}
                                      />
                                      <OutOfRange count={entry.result.outOfRange} />
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
