import Link from "next/link";
import { requireJudge } from "@/lib/access";
import { formatAgeRange } from "@/lib/age";
import { photoUrl } from "@/lib/photos";
import { photoDeclinedIds } from "@/lib/photo-consent";
import { COMPULSORY, OPTIONAL, categoriesForContestant, scoresContestantIn, sectionFraction, sectionStatus } from "@/lib/sheet";
import { judgeProgress, missingScores } from "@/lib/assignments";
import { loadCategories, loadJudge, loadRoster, loadSections, narrowToJudge } from "@/lib/sheet-store";
import { parkedPrefix, queuePrefix, sectionKey } from "@/lib/sheet-sync";
import { ensureTransferKey } from "@/lib/transfer-store";
import ContestantPhoto from "@/components/ContestantPhoto";
import SubmitScores, { SubmittedTime } from "@/components/judge/SubmitScores";
import TransferExport from "@/components/judge/TransferExport";
import TransferKeyStore from "@/components/judge/TransferKeyStore";
import UnsyncedBanner from "@/components/judge/UnsyncedBanner";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Judging" };

const STATUS_NOTICE = {
  SETUP: "The pageant is still being set up. You can preview the score sheet, but scores can't be entered until the director starts judging.",
  REGISTRATION:
    "Contestants are still registering. You can preview contestants and the score sheet, but scores can't be entered until the director starts judging.",
  COMPLETE: "Judging is complete, so your scores are locked. You can still look back over your sheet.",
};

const bigButton = "inline-flex min-h-14 items-center justify-center rounded-lg px-6 text-base font-semibold transition-colors";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const MISSING_SHOWN = 15;

/** Submitting the finished sheet (ROADMAP item 4): what's left to score, the button, or the locked notice. */
function SubmitPanel({ pageantId, pageant, judge, missing, progress, syncProps }) {
  if (judge.submittedAt) {
    return (
      <Notice tone="green">
        <p className="font-semibold">
          You submitted your scores on <SubmittedTime iso={judge.submittedAt.toISOString()} />.
        </p>
        <p className="mt-0.5">They're locked; ask the director if something needs changing.</p>
      </Notice>
    );
  }
  if (pageant.status !== "JUDGING" || progress.total === 0) return null;

  if (missing.length > 0) {
    const scoresLeft = missing.reduce((n, m) => n + m.missing.length, 0);
    const extra = missing.length - MISSING_SHOWN;
    return (
      <Panel
        title={`${plural(scoresLeft, "score")} still to enter`}
        description="Once every score is in, you can submit your sheet to the director."
      >
        <ul className="-mx-5 -my-4 divide-y divide-stone-100">
          {missing.slice(0, MISSING_SHOWN).map(({ contestant: c, event: e, missing: gaps }) => (
            <li key={`${c.id}:${e.id}`}>
              <Link
                href={`/judge/${pageantId}/score/${c.id}?event=${encodeURIComponent(e.id)}`}
                className="flex min-h-12 items-center gap-3 px-5 py-2 text-sm hover:bg-stone-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-stone-900">
                    #{c.contestantNumber ?? "—"} {c.displayName || "Unnamed contestant"}
                  </span>
                  <span className="text-stone-500"> · {e.name}</span>
                </span>
                {e.criteria.length > 1 && <Badge tone="amber">{plural(gaps.length, "score")} left</Badge>}
              </Link>
            </li>
          ))}
          {extra > 0 && <li className="px-5 py-3 text-sm text-stone-500">and {extra} more</li>}
        </ul>
      </Panel>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold text-emerald-900">All your scores are in</p>
        <p className="mt-0.5 text-sm text-emerald-800">
          Submit them to the director when you're happy with them. After that they're locked unless the director reopens them.
        </p>
      </div>
      <SubmitScores pageantId={pageantId} {...syncProps} />
    </section>
  );
}

/**
 * Progress for one contestant in the chosen scope, from this judge's saved sections.
 * Scoped to one category it counts that category's scores; for all categories it counts categories.
 */
function progressFor(contestant, categories, scope, sections) {
  const scorable = categories.filter((e) => e.criteria.length > 0);
  const sectionOf = (e) => sections.get(sectionKey(contestant.id, e.id));
  const hasFeedback = categories.some((e) => (sectionOf(e)?.comment ?? "").trim() !== "");

  if (scope) {
    const section = sectionOf(scope);
    const { scored, total } = sectionFraction(scope.criteria, section?.scores ?? {});
    return { done: total > 0 && scored === total, count: scored, of: total, unit: "score", started: scored > 0, hasFeedback };
  }
  const statuses = scorable.map((e) => sectionStatus(e, sectionOf(e)));
  const done = statuses.filter((s) => s === "done").length;
  return {
    done: scorable.length > 0 && done === scorable.length,
    count: done,
    of: scorable.length,
    unit: "category",
    started: statuses.some((s) => s !== "todo"),
    hasFeedback,
  };
}

function ProgressBadge({ progress }) {
  if (progress.of === 0) return <Badge>Nothing to score yet</Badge>;
  if (progress.done) return <Badge tone="green">Scored</Badge>;
  if (progress.started) {
    return (
      <Badge tone="amber">
        {progress.count} of {plural(progress.of, progress.unit)}
      </Badge>
    );
  }
  return <Badge>Not scored</Badge>;
}

function notApplicableNote(scope, contestant, divisionName) {
  if (scope.kind === OPTIONAL) return `Didn't enter ${scope.name}`;
  return contestant.ageGroupId ? `${scope.name} isn't part of ${divisionName}` : `${scope.name} isn't open to contestants without a division`;
}

export default async function JudgeHome({ params, searchParams }) {
  const { id } = await params;
  const { event: eventParam } = await searchParams;
  const { user, judge, pageant } = await requireJudge(id);

  const [assigned, allEvents, { divisions, contestants: everyone }, sections, transferKey] = await Promise.all([
    loadJudge(judge.id),
    loadCategories(id),
    loadRoster(id),
    loadSections(judge.id, id),
    // Stored on the tablet now, so it can still sign a transfer later with no internet (ROADMAP item 10).
    ensureTransferKey(judge.id),
  ]);
  // Only the categories and contestants this judge has been assigned.
  const { events, contestants } = narrowToJudge(assigned, allEvents, everyone);
  const missing = missingScores(assigned, events, contestants, sections);
  const noPhoto = await photoDeclinedIds(contestants.map((c) => c.id));
  const progress = judgeProgress(assigned, events, contestants, sections);
  const prefix = queuePrefix(user.id, judge.id);
  // What's on this judge's sheet, so changes left on the tablet for anything else are set aside
  // (kept, not sent) rather than refused by the server.
  const syncProps = {
    prefix,
    parkedPrefix: parkedPrefix(user.id, judge.id),
    knownKeys: contestants.flatMap((c) => events.filter((e) => scoresContestantIn(e, c)).map((e) => sectionKey(c.id, e.id))),
  };

  const scope = typeof eventParam === "string" ? (events.find((e) => e.id === eventParam) ?? null) : null;
  const scopeQuery = scope ? `?event=${encodeURIComponent(scope.id)}` : "";
  const sheetHref = (contestantId) => `/judge/${id}/score/${contestantId}${scopeQuery}`;
  const optionalNames = new Map(events.filter((e) => e.kind === OPTIONAL).map((e) => [e.id, e.name]));
  const divisionNames = new Map(divisions.map((d) => [d.id, d.name]));

  const rows = contestants.map((c) => {
    const applies = scope ? scoresContestantIn(scope, c) : true;
    const { compulsory, optional } = categoriesForContestant(events, c);
    const categories = scope ? (applies ? [scope] : []) : [...compulsory, ...optional];
    return {
      contestant: c,
      applies,
      progress: applies ? progressFor(c, categories, scope, sections) : null,
      entered: c.enteredEventIds.filter((eid) => optionalNames.has(eid)).map((eid) => ({ id: eid, name: optionalNames.get(eid) })),
    };
  });

  const applicable = rows.filter((r) => r.applies);
  const fullyScored = applicable.filter((r) => r.progress.done).length;
  const firstContestant = applicable[0]?.contestant ?? null;
  const nextToScore = applicable.find((r) => !r.progress.done && r.progress.of > 0)?.contestant ?? null;

  const groups = [
    ...divisions.map((d) => ({
      key: d.id,
      title: d.name,
      description: formatAgeRange(d) || undefined,
      rows: rows.filter((r) => r.contestant.ageGroupId === d.id),
    })),
    { key: "none", title: "No division", rows: rows.filter((r) => !r.contestant.ageGroupId || !divisionNames.has(r.contestant.ageGroupId)) },
  ].filter((g) => g.rows.length);

  const pill = (active) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium ${
      active ? "bg-plum-700 text-white" : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
    }`;

  return (
    <div className="grid gap-6">
      <UnsyncedBanner
        pageantId={id}
        {...syncProps}
        sheetHref={firstContestant ? sheetHref(firstContestant.id) : undefined}
      />

      {STATUS_NOTICE[pageant.status] && <Notice tone="amber">{STATUS_NOTICE[pageant.status]}</Notice>}

      <SubmitPanel pageantId={id} pageant={pageant} judge={assigned} missing={missing} progress={progress} syncProps={syncProps} />

      <TransferKeyStore userId={user.id} judgeId={judge.id} transferKey={transferKey} />
      {/* Inline rather than only a link: this page may already be open when the internet goes down. */}
      <details className="group rounded-xl border border-stone-200 bg-white shadow-sm">
        <summary className="flex min-h-14 cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden justify-between gap-3 px-5 py-3">
          <span>
            <span className="block font-semibold text-stone-900">No internet?</span>
            <span className="block text-sm text-stone-600">Send your scores to the director with QR codes or a file.</span>
          </span>
          <span aria-hidden="true" className="text-stone-400 transition-transform group-open:rotate-90">
            ›
          </span>
        </summary>
        <div className="grid gap-3 border-t border-stone-100 px-5 py-4">
          <TransferExport pageantId={id} judgeId={judge.id} judgeName={user.name} userId={user.id} transferKey={transferKey} />
          <Link href={`/judge/${id}/transfer`} className="inline-flex min-h-11 items-center text-sm font-medium text-plum-700 hover:underline">
            How sending without internet works
          </Link>
        </div>
      </details>

      {events.length === 0 ? (
        <EmptyState title="No categories to judge yet">
          {allEvents.length === 0
            ? "The director hasn't set up any categories to judge."
            : "The director hasn't given you any categories to judge yet."}
        </EmptyState>
      ) : (
        <nav className="flex flex-wrap gap-2" aria-label="What to score">
          <Link href={`/judge/${id}`} aria-current={!scope ? "page" : undefined} className={pill(!scope)}>
            All categories
          </Link>
          {events.map((e) => (
            <Link
              key={e.id}
              href={`/judge/${id}?event=${encodeURIComponent(e.id)}`}
              aria-current={scope?.id === e.id ? "page" : undefined}
              className={pill(scope?.id === e.id)}
            >
              {e.name}
              {e.kind === OPTIONAL && (
                <span className={`text-xs font-normal ${scope?.id === e.id ? "text-plum-100" : "text-stone-500"}`}>Optional</span>
              )}
            </Link>
          ))}
        </nav>
      )}

      {contestants.length === 0 ? (
        <EmptyState title="No contestants to score yet">
          {everyone.length === 0
            ? "Contestants appear here once they've registered."
            : "None of the registered contestants are in the divisions and categories you've been given."}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-stone-900">
              {scope ? scope.name : "All categories"}
              {scope && (
                <span className="ml-2 align-middle">
                  {scope.kind === COMPULSORY ? <Badge tone="plum">{scope.weight}% of total</Badge> : <Badge>Optional event</Badge>}
                </span>
              )}
            </p>
            <p className="mt-0.5 text-sm text-stone-600">
              {scope && scope.criteria.length === 0
                ? "This category has no score set up yet."
                : applicable.length === 0
                  ? scope?.kind === OPTIONAL
                    ? "Nobody has entered this optional event."
                    : "No contestants compete in this category."
                  : `You've fully scored ${fullyScored} of ${plural(applicable.length, "contestant")}${scope ? ` in ${scope.name}` : ""}.`}
            </p>
          </div>
          {firstContestant && (
            <div className="flex flex-wrap gap-2">
              {nextToScore && nextToScore.id !== firstContestant.id && (
                <Link href={sheetHref(nextToScore.id)} className={`${bigButton} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50`}>
                  Continue with #{nextToScore.contestantNumber ?? "—"}
                </Link>
              )}
              <Link href={sheetHref(firstContestant.id)} className={`${bigButton} bg-plum-700 text-white hover:bg-plum-800`}>
                Open score sheet
              </Link>
            </div>
          )}
        </div>
      )}

      {groups.map((g) => (
        <Panel key={g.key} title={g.title} description={g.description}>
          <ul className="-mx-5 -my-4 divide-y divide-stone-100">
            {g.rows.map(({ contestant: c, applies, progress, entered }) => {
              const body = (
                <>
                  <span className="w-10 flex-none text-right font-display text-xl text-stone-400">{c.contestantNumber ?? "—"}</span>
                  <ContestantPhoto url={noPhoto.has(c.id) ? null : photoUrl(c)} name={c.displayName} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-stone-900">{c.displayName || "Unnamed contestant"}</span>
                    {entered.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {entered.map((e) => (
                          <Badge key={e.id}>{e.name}</Badge>
                        ))}
                      </span>
                    )}
                    {!applies && (
                      <span className="mt-1 block text-xs text-stone-500">{notApplicableNote(scope, c, divisionNames.get(c.ageGroupId))}</span>
                    )}
                  </span>
                  {applies && (
                    <span className="flex flex-none flex-wrap items-center justify-end gap-1.5">
                      {progress.hasFeedback && <Badge tone="plum">Feedback</Badge>}
                      <ProgressBadge progress={progress} />
                    </span>
                  )}
                </>
              );
              return (
                <li key={c.id}>
                  {applies ? (
                    <Link href={sheetHref(c.id)} className="flex min-h-16 items-center gap-4 px-5 py-3 hover:bg-stone-50">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex min-h-16 items-center gap-4 px-5 py-3 opacity-50" aria-disabled="true">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
