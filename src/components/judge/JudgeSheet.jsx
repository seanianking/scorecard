"use client";

// The judge's score sheet (ROADMAP items 2 and 5). The page loads everything this judge needs for the
// whole pageant, so switching contestant or category happens here in the browser, and a sheet that's
// already open keeps working when the venue's internet drops. Changes are saved on the tablet first
// and synced by useSheetSync.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CategorySection from "@/components/judge/CategorySection";
import ContestantPhoto from "@/components/ContestantPhoto";
import SyncStatus from "@/components/judge/SyncStatus";
import TransferExport from "@/components/judge/TransferExport";
import { useSheetSync } from "@/components/judge/useSheetSync";
import { missingScores } from "@/lib/assignments";
import { categoriesForContestant, scoresContestantIn, sectionStatus, sheetTotal } from "@/lib/sheet";
import { emptySection, nextVersion, sectionKey, toEntry } from "@/lib/sheet-sync";

const ALL = "all";
// The sheet's lists are already narrowed to this judge's assignment, so check them as if unrestricted.
const WHOLE_SHEET = { allDivisions: true, allCategories: true, ageGroupIds: [], eventIds: [] };
const STATUS_DOT = {
  done: "bg-emerald-500",
  started: "bg-amber-400",
  todo: "bg-stone-300",
};

function sheetUrl(pageantId, contestantId, scope) {
  return `/judge/${pageantId}/score/${contestantId}${scope === ALL ? "" : `?event=${encodeURIComponent(scope)}`}`;
}

/** done / started / todo for one contestant across the categories in scope. */
function contestantStatus(contestant, events, sections) {
  if (!events.length) return "todo";
  const statuses = events.map((e) => sectionStatus(e, sections.get(sectionKey(contestant.id, e.id))));
  if (statuses.every((s) => s === "done")) return "done";
  return statuses.some((s) => s !== "todo") ? "started" : "todo";
}

export default function JudgeSheet({
  pageant,
  judgeName,
  userId,
  judgeId,
  transferKey,
  storagePrefix,
  parkedPrefix,
  divisions,
  events,
  generalComments,
  contestants,
  initialSections,
  roster,
  serverNow,
  initialContestantId,
  initialScope,
  locked,
  lockedMessage,
}) {
  const [scope, setScope] = useState(events.some((e) => e.id === initialScope) ? initialScope : ALL);
  const [currentId, setCurrentId] = useState(initialContestantId);
  const lastVersion = useRef(0);
  const divisionName = useMemo(() => new Map(divisions.map((d) => [d.id, d.name])), [divisions]);

  // Every section this judge can score; queued changes for anything else can't be saved.
  const knownKeys = useMemo(() => {
    const keys = new Set();
    for (const c of contestants) {
      for (const e of events) if (scoresContestantIn(e, c)) keys.add(sectionKey(c.id, e.id));
    }
    return keys;
  }, [contestants, events]);

  // Always sending, even when judging is closed: the server then says so, and the judge sees that
  // changes on this tablet haven't been sent rather than a misleading "saved".
  const sync = useSheetSync({
    pageantId: pageant.id,
    prefix: storagePrefix,
    parkedPrefix,
    initialSections,
    knownKeys,
    roster,
    serverNow,
  });

  // Offer the no-internet transfer once changes are stuck on the tablet, and keep offering it until
  // everything has reached the server (a retry briefly shows "Saving…" and mustn't close it).
  const stuck = sync.status.pending > 0 && !["saved", "saving", "waiting"].includes(sync.status.state);
  const [showTransfer, setShowTransfer] = useState(false);
  useEffect(() => {
    if (stuck) setShowTransfer(true);
    else if (sync.status.pending === 0 && sync.status.state === "saved") setShowTransfer(false);
  }, [stuck, sync.status.pending, sync.status.state]);
  const { sections } = sync;
  const allScored = useMemo(
    () => knownKeys.size > 0 && events.some((e) => e.criteria.length > 0) && missingScores(WHOLE_SHEET, events, contestants, sections).length === 0,
    [knownKeys, events, contestants, sections],
  );

  // Status dot per contestant, worked out once per render rather than per category.
  const categoriesById = useMemo(
    () => new Map(contestants.map((c) => {
      const { compulsory, optional } = categoriesForContestant(events, c);
      return [c.id, [...compulsory, ...optional]];
    })),
    [contestants, events],
  );

  const scopeEvent = scope === ALL ? null : events.find((e) => e.id === scope);
  // Contestants this judge scores in the chosen category, in stage order.
  const visible = useMemo(
    () => (scopeEvent ? contestants.filter((c) => scoresContestantIn(scopeEvent, c)) : contestants),
    [contestants, scopeEvent],
  );
  const contestant = visible.find((c) => c.id === currentId) ?? contestants.find((c) => c.id === currentId) ?? visible[0];
  const index = visible.findIndex((c) => c.id === contestant?.id);
  const prev = index > 0 ? visible[index - 1] : null;
  const next = index >= 0 && index < visible.length - 1 ? visible[index + 1] : null;

  // Keep the address bar in step so a reload (when online) comes back to the same place.
  useEffect(() => {
    if (!contestant) return;
    const url = sheetUrl(pageant.id, contestant.id, scope);
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
  }, [pageant.id, contestant, scope]);

  const go = useCallback((c) => {
    if (!c) return;
    setCurrentId(c.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Preload every contestant's photo so they still show if the connection drops later.
  useEffect(() => {
    const urls = contestants.map((c) => c.photoUrl).filter(Boolean);
    let cancelled = false;
    let i = 0;
    const loadNext = () => {
      if (cancelled || i >= urls.length) return;
      const img = new Image();
      img.onload = img.onerror = loadNext;
      img.src = urls[i++];
    };
    for (let k = 0; k < 3; k++) loadNext();
    return () => {
      cancelled = true;
    };
  }, [contestants]);

  const changeSection = useCallback(
    (contestantId, eventId, nextSection) => {
      const key = sectionKey(contestantId, eventId);
      const previous = sections.get(key) ?? emptySection();
      const version = nextVersion(sync.now(), previous.version, lastVersion.current);
      lastVersion.current = version;
      sync.save(key, toEntry(contestantId, eventId, nextSection, version));
    },
    [sections, sync],
  );

  if (!contestant) {
    return <p className="text-sm text-stone-500">No contestants to score yet.</p>;
  }

  const { compulsory, optional } = categoriesForContestant(events, contestant);
  const shown = scopeEvent ? [scopeEvent] : [...compulsory, ...optional];
  const scopeEvents = scopeEvent ? [scopeEvent] : null;
  const total = sheetTotal(compulsory, (eventId) => sections.get(sectionKey(contestant.id, eventId))?.scores ?? {});
  const inScope = !scopeEvent || scoresContestantIn(scopeEvent, contestant);

  return (
    <div className="grid gap-5">
      {/* Sticky bar: categories and save status. */}
      <div className="sticky top-0 z-20 -mx-4 grid gap-2 border-b border-stone-200 bg-[var(--background)]/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-b-xl sm:px-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
            {[{ id: ALL, name: "Whole sheet" }, ...events].map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setScope(e.id)}
                aria-pressed={scope === e.id}
                className={`min-h-11 whitespace-nowrap rounded-full px-4 text-sm font-medium ${
                  scope === e.id ? "bg-plum-700 text-white" : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                }`}
              >
                {e.name}
                {e.kind === "OPTIONAL" && <span className="ml-1 text-xs opacity-75">(optional)</span>}
              </button>
            ))}
          </nav>
          <SyncStatus status={sync.status} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(prev)}
            disabled={!prev}
            className="min-h-12 flex-none rounded-lg border border-stone-300 bg-white px-4 font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-30"
          >
            ← Prev
          </button>
          <ol className="flex flex-1 gap-1.5 overflow-x-auto py-1" aria-label="Contestants">
            {visible.map((c) => {
              const status = contestantStatus(c, scopeEvents ?? categoriesById.get(c.id), sections);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => go(c)}
                    aria-current={c.id === contestant.id ? "true" : undefined}
                    title={`#${c.number ?? "?"} ${c.name}`}
                    className={`relative flex min-h-11 min-w-12 items-center justify-center rounded-lg px-2 text-base font-semibold tabular-nums ${
                      c.id === contestant.id ? "bg-plum-700 text-white" : "border border-stone-300 bg-white text-stone-700"
                    }`}
                  >
                    {c.number ?? "?"}
                    <span className={`absolute right-1 top-1 h-2 w-2 rounded-full ${STATUS_DOT[status]}`} aria-label={status} />
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            onClick={() => go(next)}
            disabled={!next}
            className="min-h-12 flex-none rounded-lg bg-plum-700 px-4 font-medium text-white hover:bg-plum-800 disabled:opacity-30"
          >
            Next →
          </button>
        </div>
      </div>

      {locked && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{lockedMessage}</p>}
      {!locked && allScored && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          All your scores are in. Submit them from your judging home.
          <Link href={`/judge/${pageant.id}`} className="inline-flex min-h-11 items-center font-medium underline">
            Go to judging home
          </Link>
        </p>
      )}
      {sync.outdated && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The director changed the contestant list or categories since this sheet opened.
          <button
            type="button"
            onClick={() => {
              // Tells lock mode this reload is on purpose, so it doesn't ask "Leave this page?".
              document.documentElement.dataset.reloading = "1";
              window.location.reload();
            }}
            className="min-h-11 rounded-md bg-white px-3 font-medium text-amber-900 underline"
          >
            Refresh the sheet
          </button>
          <span className="text-xs opacity-80">Your changes on this tablet are kept.</span>
        </p>
      )}
      {/* No internet for a while: hand the unsent changes over as QR codes or a file (ROADMAP item 10).
          Built here rather than linked, because another page can't load while the connection is down.
          It stays put while retries come and go, so QR codes being scanned don't vanish. */}
      {transferKey !== undefined && showTransfer && (
        <details className="rounded-lg border border-amber-300 bg-white">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-amber-900">
            No internet? Send these changes to the tabulator with QR codes or a file
          </summary>
          <div className="border-t border-amber-200 p-4">
            <TransferExport
              pageantId={pageant.id}
              judgeId={judgeId}
              judgeName={judgeName}
              userId={userId}
              transferKey={transferKey}
              getStore={sync.getStore}
            />
          </div>
        </details>
      )}
      {sync.notice && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          {sync.notice}
          <button type="button" onClick={sync.dismissNotice} className="min-h-11 rounded-md px-3 font-medium underline">
            Dismiss
          </button>
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="grid content-start gap-6 lg:col-span-3">
          <section className="rounded-xl border border-stone-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center gap-4 border-b border-stone-100 px-5 py-4">
              {contestant.photoUrl ? (
                <a href={contestant.photoUrl} target="_blank" rel="noopener" title="Open full-size photo">
                  <ContestantPhoto url={contestant.photoUrl} name={contestant.name} size="lg" />
                </a>
              ) : (
                <ContestantPhoto name={contestant.name} size="lg" />
              )}
              <div className="flex min-w-0 flex-col">
                <span className="font-display text-4xl text-stone-400">#{contestant.number ?? "?"}</span>
                <span className="font-display text-2xl text-stone-900">{contestant.name}</span>
                <span className="mt-1 text-sm text-stone-500">
                  {divisionName.get(contestant.ageGroupId) ?? "No division"}
                  {contestant.age != null && ` · Age ${contestant.age}`}
                </span>
                {!contestant.photoUrl && <span className="mt-1 text-xs text-amber-700">No photo on file</span>}
              </div>
              <p className="ml-auto text-xs text-stone-500">Scoring as {judgeName}</p>
            </header>
            <div className="px-5 pb-2">
              {!inScope && (
                <p className="py-6 text-sm text-stone-500">
                  {contestant.name} doesn't compete in {scopeEvent.name}.{" "}
                  <button type="button" className="font-medium text-plum-700 underline" onClick={() => setScope(ALL)}>
                    Show the whole sheet
                  </button>
                </p>
              )}
              {inScope && shown.length === 0 && (
                <p className="py-6 text-sm text-stone-500">No categories apply to this contestant's division.</p>
              )}
              {inScope &&
                shown.map((event, i) => (
                  <div key={`${contestant.id}:${event.id}`}>
                    {!scopeEvent && event.kind === "OPTIONAL" && (i === 0 || shown[i - 1].kind !== "OPTIONAL") && (
                      <h2 className="mt-4 border-t-2 border-stone-200 pt-6 font-display text-2xl text-stone-900">Optional events</h2>
                    )}
                    <CategorySection
                      event={event}
                      section={sections.get(sectionKey(contestant.id, event.id)) ?? emptySection()}
                      generalComments={generalComments}
                      disabled={locked}
                      problem={sync.problems.get(sectionKey(contestant.id, event.id))}
                      onChange={(nextSection) => changeSection(contestant.id, event.id, nextSection)}
                    />
                  </div>
                ))}
            </div>
            {compulsory.length > 0 && (
              <footer className="flex flex-wrap items-baseline justify-between gap-2 rounded-b-xl border-t border-stone-200 bg-stone-50 px-5 py-4">
                <span className="text-lg font-semibold text-stone-900">
                  Weighted total: <span className="tabular-nums">{total.points.toFixed(2)}</span>{" "}
                  <span className="font-normal text-stone-500">of {total.possible} points</span>
                </span>
                <span className={total.scoredCount === total.categoryCount ? "text-emerald-700" : "text-stone-500"}>
                  {total.scoredCount} of {total.categoryCount} categories scored
                </span>
              </footer>
            )}
          </section>

          <div className="flex justify-between gap-3">
            <button
              type="button"
              onClick={() => go(prev)}
              disabled={!prev}
              className="min-h-12 rounded-lg border border-stone-300 bg-white px-5 font-medium text-stone-800 hover:bg-stone-50 disabled:invisible"
            >
              ← {prev ? `#${prev.number ?? "?"} ${prev.name}` : "Previous"}
            </button>
            <button
              type="button"
              onClick={() => go(next)}
              disabled={!next}
              className="min-h-12 rounded-lg bg-plum-700 px-5 font-medium text-white hover:bg-plum-800 disabled:invisible"
            >
              {next ? `Next: #${next.number ?? "?"} ${next.name}` : "Next"} →
            </button>
          </div>
        </div>

        <aside className="lg:col-span-2">
          <section className="rounded-xl border border-stone-200 bg-white shadow-sm lg:sticky lg:top-40">
            <h2 className="border-b border-stone-100 px-5 py-4 font-semibold text-stone-900">Contestant bio</h2>
            <dl className="grid gap-3 px-5 py-4 text-sm">
              {contestant.answers.length === 0 && <p className="text-stone-500">No bio answers.</p>}
              {contestant.answers.map((a) => (
                <div key={a.id}>
                  <dt className="text-stone-500">{a.prompt}</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-stone-900">{a.value || <span className="text-stone-400">No answer</span>}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
