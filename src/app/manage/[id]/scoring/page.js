import Link from "next/link";
import { requireStaff } from "@/lib/access";
import { judgeProgress, judgeScores } from "@/lib/assignments";
import { loadResults } from "@/lib/results";
import { OPTIONAL } from "@/lib/sheet";
import { sectionKey } from "@/lib/sheet-sync";
import { loadSections } from "@/lib/sheet-store";
import { reopenJudge } from "@/app/actions/judging";
import { importTransfer } from "@/app/actions/transfer";
import ImportTransfer from "@/components/manage/ImportTransfer";
import ScoringAutoRefresh from "@/components/manage/ScoringAutoRefresh";
import ScoringReopen from "@/components/manage/ScoringReopen";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Scoring" };

// This page is the director's live view of judging, so it must never be served from a cache.
export const dynamic = "force-dynamic";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "just now", "3 min ago", "2 hr ago", "yesterday", "4 days ago". */
function timeAgo(date, now) {
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

const CELL_STYLES = {
  none: "bg-stone-50 text-stone-400",
  empty: "bg-red-50 text-red-800",
  partial: "bg-amber-50 text-amber-900",
  done: "bg-emerald-50 text-emerald-800",
};

const CELL_TITLES = {
  none: "Not assigned",
  empty: "Not started",
  partial: "In progress",
  done: "Finished",
};

/**
 * One judge's progress on one contestant across the shown categories.
 * With every category shown, it counts finished categories; with one category picked, it counts scores.
 */
function cellFor(judge, contestant, events, sections, byScore) {
  const assigned = events.filter((e) => judgeScores(judge, e, contestant));
  if (!assigned.length) return { state: "none", label: "—" };

  let done = 0;
  let total = 0;
  let started = false;
  for (const event of assigned) {
    const scores = sections.get(sectionKey(contestant.id, event.id))?.scores ?? {};
    const scored = event.criteria.filter((c) => scores[c.id] != null).length;
    if (scored > 0) started = true;
    if (byScore) {
      done += scored;
      total += event.criteria.length;
    } else {
      total += 1;
      if (scored === event.criteria.length) done += 1;
    }
  }
  if (done === total) return { state: "done", label: "✓", done, total };
  return { state: started || done > 0 ? "partial" : "empty", label: `${done}/${total}`, done, total };
}

function Legend({ byScore }) {
  const items = [
    { state: "done", label: "✓", text: "Finished" },
    { state: "partial", label: byScore ? "1/2" : "2/3", text: "In progress" },
    { state: "empty", label: byScore ? "0/2" : "0/3", text: "Not started" },
    { state: "none", label: "—", text: "Not this judge's contestant or category" },
  ];
  return (
    <div className="flex flex-col gap-2 text-sm text-stone-600">
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {items.map((i) => (
          <li key={i.state} className="flex items-center gap-2">
            <span
              aria-hidden
              className={`inline-flex h-7 min-w-10 items-center justify-center rounded-md px-1.5 text-xs font-semibold tabular-nums ${CELL_STYLES[i.state]}`}
            >
              {i.label}
            </span>
            {i.text}
          </li>
        ))}
      </ul>
      <p className="text-xs text-stone-500">
        {byScore
          ? "Numbers are scores entered out of scores needed in this category."
          : "Numbers are categories finished out of the categories that judge scores for that contestant."}
      </p>
    </div>
  );
}

function EventPills({ base, events, selectedId }) {
  const pill = (active) =>
    `inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${
      active ? "border-plum-700 bg-plum-700 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
    }`;
  return (
    <nav aria-label="Show one category" className="flex flex-wrap gap-2">
      <Link href={base} className={pill(!selectedId)} aria-current={!selectedId ? "page" : undefined}>
        All categories
      </Link>
      {events.map((e) => (
        <Link
          key={e.id}
          href={`${base}?event=${encodeURIComponent(e.id)}`}
          className={pill(selectedId === e.id)}
          aria-current={selectedId === e.id ? "page" : undefined}
        >
          {e.name}
          {e.kind === OPTIONAL ? " (optional)" : ""}
        </Link>
      ))}
    </nav>
  );
}

export default async function ScoringPage({ params, searchParams }) {
  const { id } = await params;
  const { event: eventParam } = await searchParams;
  const { pageant, role } = await requireStaff(id);
  // Tabulators watch the same grid, without Reopen or links to director-only pages (reopenJudge
  // refuses them anyway).
  const isDirector = role === "DIRECTOR";
  const { events, divisions, rows, judges } = await loadResults(id);
  const sectionsByJudge = new Map(
    await Promise.all(judges.map(async (j) => [j.id, await loadSections(j.id, id)])),
  );

  const base = `/manage/${id}/scoring`;
  const selected = typeof eventParam === "string" ? events.find((e) => e.id === eventParam) : undefined;
  const shown = selected ? [selected] : events;
  const byScore = Boolean(selected);
  const contestants = rows.map((r) => r.contestant);
  const now = new Date();
  const judging = pageant.status === "JUDGING";

  const outOfRange = rows.reduce((sum, r) => sum + r.outOfRange + r.optional.reduce((s, o) => s + o.outOfRange, 0), 0);
  const submittedCount = judges.filter((j) => j.submittedAt).length;

  // Divisions in setup order, then anyone without a division.
  const known = new Set(divisions.map((d) => d.id));
  const groups = [
    ...divisions.map((d) => ({ key: d.id, title: d.name, list: contestants.filter((c) => c.ageGroupId === d.id) })),
    { key: "none", title: "No division", list: contestants.filter((c) => !known.has(c.ageGroupId)) },
  ].filter((g) => g.list.length);

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-display text-2xl text-stone-900">Live scoring</h2>
        <p className="text-sm text-stone-600">
          {judges.length > 0
            ? `${submittedCount} of ${plural(judges.length, "judge")} submitted.`
            : "Who has scored whom, as judges' tablets send their scores."}
        </p>
      </div>
      <ScoringAutoRefresh updatedAt={now.toISOString()} enabled={judging} />
    </div>
  );

  if (!judges.length || !contestants.length) {
    return (
      <div className="grid gap-6">
        {header}
        {!judges.length ? (
          <EmptyState title="No judges yet">
            {isDirector ? (
              <>
                <Link href={`/manage/${id}/people`} className="text-plum-700 hover:underline">
                  Invite judges
                </Link>{" "}
                to see their progress here.
              </>
            ) : (
              "Judges' progress shows here once the director invites them."
            )}
          </EmptyState>
        ) : (
          <EmptyState title="No registered contestants yet">The grid fills in as contestants register.</EmptyState>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {header}

      {(pageant.status === "SETUP" || pageant.status === "REGISTRATION") && (
        <Notice tone="plum">
          Judging hasn&rsquo;t started yet.{isDirector ? " Start judging from the Overview tab." : ""}
        </Notice>
      )}
      {pageant.status === "COMPLETE" && <Notice tone="green">Judging is closed and scores are locked.</Notice>}
      {outOfRange > 0 && (
        <Notice tone="red">
          {plural(outOfRange, "score")} {outOfRange === 1 ? "doesn't" : "don't"} fit the current score range.{" "}
          <Link href={`/manage/${id}/results`} className="font-medium underline">
            See which on the Results tab
          </Link>
        </Notice>
      )}

      {events.length > 1 && <EventPills base={base} events={events} selectedId={selected?.id} />}

      <Panel>
        <div className="-mx-5 -my-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-left text-sm">
            <thead className="align-bottom text-xs text-stone-500">
              <tr>
                <th scope="col" className="sticky left-0 z-10 min-w-44 border-b border-stone-200 bg-white px-4 py-3 font-medium uppercase tracking-wide">
                  Contestant
                </th>
                {judges.map((j) => {
                  const progress = judgeProgress(j, shown, contestants, sectionsByJudge.get(j.id));
                  // Work added to their sheet after they submitted (a walk-in, a new score).
                  const overall = j.submittedAt ? judgeProgress(j, events, contestants, sectionsByJudge.get(j.id)) : null;
                  const addedSince = overall ? overall.total - overall.done : 0;
                  return (
                    <th key={j.id} scope="col" className="min-w-36 border-b border-stone-200 px-3 py-3 font-normal">
                      <div className="flex flex-col items-start gap-1">
                        <span className="text-sm font-semibold text-stone-800">{j.name || "Unnamed judge"}</span>
                        {j.submittedAt && addedSince > 0 ? (
                          <>
                            <Badge tone="amber">Submitted</Badge>
                            <span className="text-amber-800">
                              {plural(addedSince, "new score")} added since.{" "}
                              {isDirector ? "Reopen them to finish." : "The director can reopen them to finish."}
                            </span>
                          </>
                        ) : j.submittedAt ? (
                          <Badge tone="green">Submitted</Badge>
                        ) : progress.total === 0 ? (
                          <span>Nothing to score{selected ? " here" : ""}</span>
                        ) : (
                          <span className="tabular-nums">
                            {progress.done} of {plural(progress.total, "score")}
                          </span>
                        )}
                        <span>{j.lastSyncedAt ? `Last sent ${timeAgo(j.lastSyncedAt, now.getTime())}` : "Hasn't sent scores yet"}</span>
                        {j.submittedAt && judging && isDirector && (
                          <ScoringReopen action={reopenJudge.bind(null, id, j.id)} judgeName={j.name || "this judge"} />
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.key}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={judges.length + 1}
                    className="border-b border-stone-200 bg-stone-50 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    {g.title} · {plural(g.list.length, "contestant")}
                  </th>
                </tr>
                {g.list.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="sticky left-0 z-10 border-b border-stone-100 bg-white px-4 py-1 font-normal">
                      {isDirector ? (
                        <Link
                          href={`/manage/${id}/contestants/${c.id}`}
                          className="flex min-h-11 items-center gap-2 font-medium text-plum-800 hover:underline"
                        >
                          {c.contestantNumber != null && <span className="tabular-nums text-stone-400">#{c.contestantNumber}</span>}
                          {c.displayName || "Unnamed contestant"}
                        </Link>
                      ) : (
                        <span className="flex min-h-11 items-center gap-2 font-medium text-stone-900">
                          {c.contestantNumber != null && <span className="tabular-nums text-stone-400">#{c.contestantNumber}</span>}
                          {c.displayName || "Unnamed contestant"}
                        </span>
                      )}
                    </th>
                    {judges.map((j) => {
                      const cell = cellFor(j, c, shown, sectionsByJudge.get(j.id), byScore);
                      return (
                        <td key={j.id} className="border-b border-stone-100 px-3 py-1">
                          <span
                            title={CELL_TITLES[cell.state]}
                            className={`inline-flex h-9 min-w-12 items-center justify-center rounded-md px-2 text-sm font-semibold tabular-nums ${CELL_STYLES[cell.state]}`}
                          >
                            <span aria-hidden>{cell.label}</span>
                            <span className="sr-only">
                              {cell.state === "none"
                                ? CELL_TITLES.none
                                : `${CELL_TITLES[cell.state]}: ${cell.done} of ${cell.total} ${byScore ? "scores" : "categories"}`}
                            </span>
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Panel>

      <Legend byScore={byScore} />

      {/* Directors and tabulators: the scores are the judge's own, signed by their tablet. */}
      <ImportTransfer action={importTransfer.bind(null, id)} judging={judging} />
    </div>
  );
}
