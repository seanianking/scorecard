import { db } from "@/lib/db";
import { requireContestant } from "@/lib/access";
import { ageOn, eligibilityDate, formatAgeRange, formatDate } from "@/lib/age";
import { loadResults } from "@/lib/results";
import { photoUrl } from "@/lib/photos";
import { OPTIONAL } from "@/lib/sheet";
import ContestantPhoto from "@/components/ContestantPhoto";
import { ContestantAwards, DROP_HIGH_LOW_NOTE, awardsFor, droppedNote, ordinal } from "@/components/results/awards";
import { Badge, ButtonLink, Notice, Panel } from "@/components/ui";

const STATUS_MESSAGE = {
  SETUP: "The director is still setting things up. Registration will open soon.",
  REGISTRATION: "Registration is open. You can edit your entry until it closes.",
  JUDGING: "Registration is closed and judging is underway. Good luck!",
  COMPLETE: "Judging is complete. Results will appear here once the director publishes them.",
};

const ORDER = [{ sortOrder: "asc" }, { id: "asc" }];
const NO_DIVISION = "none";

const num = (value) => Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** "1st of 6", "Tied 2nd of 6" */
function placement(rank, list) {
  const tied = list.filter((x) => x.rank === rank).length > 1;
  return `${tied ? "Tied " : ""}${ordinal(rank)} of ${list.length}`;
}

function Feedback({ items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-3 grid gap-2">
      {items.map((f) => (
        <blockquote key={f.id} className="rounded-lg bg-plum-50 p-3 text-sm">
          <p className="whitespace-pre-wrap text-stone-800">{f.comment}</p>
          <footer className="mt-1 text-xs text-stone-500">Judge {f.judgeNumber}</footer>
        </blockquote>
      ))}
    </div>
  );
}

function CriteriaBreakdown({ criteria }) {
  // A category with a single score shows only its points; sub-scores are listed when there are several.
  if (criteria.length < 2) return null;
  return (
    <ul className="mt-2 grid gap-1 text-sm">
      {criteria.map((c) => (
        <li key={c.criterionId} className="flex justify-between text-stone-700">
          <span>{c.name}</span>
          <span className="text-right tabular-nums">
            {c.average == null ? "—" : num(c.average)} of {num(c.maxScore)}
            {droppedNote(c) && <span className="block text-xs text-stone-500">{droppedNote(c)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default async function CompeteHome({ params, searchParams }) {
  const { id } = await params;
  const { saved } = await searchParams;
  const { contestant, pageant } = await requireContestant(id);

  const [ageGroup, questions, answers, enteredEvents] = await Promise.all([
    contestant.ageGroupId ? db.ageGroup.findFirst({ where: { id: contestant.ageGroupId, pageantId: id } }) : null,
    db.question.findMany({ where: { pageantId: id }, orderBy: ORDER }),
    db.answer.findMany({ where: { contestantId: contestant.id } }),
    db.event.findMany({
      where: { pageantId: id, kind: OPTIONAL, entrants: { some: { contestantId: contestant.id } } },
      orderBy: ORDER,
      select: { id: true, name: true },
    }),
  ]);
  const answerMap = new Map(answers.map((a) => [a.questionId, a.value]));
  const showResults = Boolean(pageant.resultsPublished && pageant.status === "COMPLETE" && contestant.registeredAt);
  const divisionName = ageGroup?.name ?? "No division";

  let result = null;
  let placementText = null;
  let optionalPlacements = [];
  let awardPlacements = [];
  let dropHighLow = false;
  const feedbackByEvent = new Map();
  if (showResults) {
    const [{ rows, groups, optionalStandings, awards, dropHighLow: dropped }, feedback, judges] = await Promise.all([
      loadResults(id),
      // Empty comments are sync records, not feedback.
      db.feedback.findMany({
        where: { contestantId: contestant.id, comment: { not: "" }, judge: { pageantId: id } },
        select: { id: true, judgeId: true, eventId: true, comment: true },
      }),
      db.judge.findMany({ where: { pageantId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } }),
    ]);
    result = rows.find((r) => r.contestant.id === contestant.id) ?? null;
    dropHighLow = dropped;
    // Only this contestant's own placings: never other contestants' names or scores.
    if (result) awardPlacements = awardsFor(awards, contestant.id);
    const group = groups.get(contestant.ageGroupId ?? NO_DIVISION) ?? [];
    if (result && group.length) placementText = placement(result.rank, group);

    optionalPlacements = optionalStandings.flatMap(({ event, groups: byDivision }) => {
      const list = byDivision.get(contestant.ageGroupId ?? NO_DIVISION) ?? [];
      const mine = list.find((x) => x.contestant.id === contestant.id);
      return mine ? [{ event, entry: mine, placement: placement(mine.rank, list) }] : [];
    });

    // Feedback is anonymous: judges are numbered in the order they joined, never named.
    const judgeNumber = new Map(judges.map((j, i) => [j.id, i + 1]));
    for (const f of feedback) {
      if (!f.comment.trim() || !judgeNumber.has(f.judgeId)) continue;
      if (!feedbackByEvent.has(f.eventId)) feedbackByEvent.set(f.eventId, []);
      feedbackByEvent.get(f.eventId).push({ ...f, judgeNumber: judgeNumber.get(f.judgeId) });
    }
    for (const list of feedbackByEvent.values()) list.sort((a, b) => a.judgeNumber - b.judgeNumber);
  }

  const age = contestant.dateOfBirth ? ageOn(contestant.dateOfBirth, eligibilityDate(pageant)) : null;

  return (
    <div className="grid gap-6">
      {saved && <Notice tone="green">Your registration has been saved.</Notice>}
      {!contestant.registeredAt && pageant.status === "REGISTRATION" ? (
        <Panel title="Finish registering">
          <p className="mb-4 text-sm text-stone-600">
            You've accepted the invitation. Now choose your division and tell the judges about yourself.
          </p>
          <ButtonLink href={`/compete/${id}/register`}>Complete registration</ButtonLink>
        </Panel>
      ) : (
        <Notice tone={showResults ? "green" : pageant.status === "REGISTRATION" ? "plum" : "amber"}>
          {contestant.registeredAt
            ? showResults
              ? "Final results are in. Thank you for competing!"
              : STATUS_MESSAGE[pageant.status]
            : "You didn't complete your registration before it closed. Contact the director."}
        </Notice>
      )}

      {showResults && !result && (
        <Notice tone="amber">Your results aren't available. Please contact the director.</Notice>
      )}

      {result && (
        <Panel title="Your results">
          <div className="flex flex-wrap items-end gap-8">
            {placementText && (
              <div>
                <p className="font-display text-5xl text-plum-800">{ordinal(result.rank)}</p>
                <p className="text-sm text-stone-600">
                  {placementText} in {divisionName}
                </p>
              </div>
            )}
            <div>
              <p className="text-2xl font-semibold tabular-nums text-stone-900">{num(result.percent)}%</p>
              <p className="text-sm text-stone-600">
                {num(result.totalPoints)} of {num(result.totalPossible)} points
              </p>
            </div>
          </div>

          {awardPlacements.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-4">
              <h3 className="mb-2 font-semibold text-stone-900">Your awards</h3>
              <ContestantAwards placements={awardPlacements} />
            </div>
          )}

          {dropHighLow && <p className="mt-4 text-xs text-stone-500">{DROP_HIGH_LOW_NOTE}</p>}

          {result.categories.length > 0 && (
            <div className="mt-6 grid gap-5">
              {result.categories.map((c) => (
                <div key={c.eventId} className="border-t border-stone-100 pt-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-semibold text-stone-900">{c.name}</h3>
                    <span className="text-sm tabular-nums text-stone-600">
                      {num(c.points)} of {num(c.weight)} points
                    </span>
                  </div>
                  <CriteriaBreakdown criteria={c.criteria} />
                  <Feedback items={feedbackByEvent.get(c.eventId)} />
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {result && optionalPlacements.length > 0 && (
        <Panel title="Optional events" description="Ranked separately among the contestants who entered. They don't count toward your total.">
          <div className="grid gap-5">
            {optionalPlacements.map(({ event, entry, placement: text }, i) => (
              <div key={event.id} className={i > 0 ? "border-t border-stone-100 pt-4" : ""}>
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <h3 className="font-semibold text-stone-900">{event.name}</h3>
                  <span className="text-sm text-stone-600">
                    <span className="font-semibold text-plum-800">{text}</span> in {divisionName} ·{" "}
                    <span className="tabular-nums">{num(entry.percent)}%</span>
                  </span>
                </div>
                <CriteriaBreakdown criteria={entry.result.criteria} />
                <Feedback items={feedbackByEvent.get(event.id)} />
              </div>
            ))}
          </div>
        </Panel>
      )}

      {contestant.registeredAt && (
        <Panel
          title="Your registration"
          actions={
            pageant.status === "REGISTRATION" && (
              <ButtonLink href={`/compete/${id}/register`} variant="secondary">
                Edit
              </ButtonLink>
            )
          }
        >
          <dl className="grid gap-4 text-sm">
            <div className="flex items-center gap-4">
              <ContestantPhoto url={photoUrl(contestant)} name={contestant.displayName} size="lg" />
              {!contestant.photoKey && (
                <p className="text-stone-500">
                  No photo yet.{pageant.status === "REGISTRATION" && " Add one so judges can recognize you."}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-stone-500">Name</dt>
                <dd className="font-medium">{contestant.displayName || "—"}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Contestant #</dt>
                <dd className="font-medium">{contestant.contestantNumber ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Division</dt>
                <dd className="font-medium">
                  {ageGroup?.name ?? "—"}
                  {ageGroup && formatAgeRange(ageGroup) && (
                    <span className="block text-xs font-normal text-stone-500">{formatAgeRange(ageGroup)}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">
                  {pageant.eventDate ? `Age on ${formatDate(eligibilityDate(pageant))}` : "Age"}
                </dt>
                <dd className="font-medium">{age ?? "—"}</dd>
              </div>
            </div>
            {enteredEvents.length > 0 && (
              <div>
                <dt className="text-stone-500">Optional events</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {enteredEvents.map((e) => (
                    <Badge key={e.id}>{e.name}</Badge>
                  ))}
                </dd>
              </div>
            )}
            {questions.map((q) => (
              <div key={q.id}>
                <dt className="text-stone-500">{q.prompt}</dt>
                <dd className="mt-0.5 whitespace-pre-wrap">{answerMap.get(q.id) || <span className="text-stone-400">No answer</span>}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}
    </div>
  );
}
