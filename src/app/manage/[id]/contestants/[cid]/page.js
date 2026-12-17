import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { ageOn, eligibilityDate, formatAgeRange, formatDate } from "@/lib/age";
import { loadResults } from "@/lib/results";
import { photoUrl } from "@/lib/photos";
import { isValidScore, scaleOf, shortScale } from "@/lib/scales";
import { categoriesForContestant, OPTIONAL } from "@/lib/sheet";
import { removeContestantPhoto, uploadContestantPhoto } from "@/app/actions/photos";
import PhotoUploader from "@/components/PhotoUploader";
import { removeContestant, updateContestant } from "@/app/actions/people";
import { recordPaperConsent } from "@/app/actions/consent";
import { ContestantAdminForm, RemoveButton } from "@/components/manage/PeopleEditors";
import PaperConsentForm from "@/components/manage/PaperConsentForm";
import LocalTime from "@/components/manage/AuditLogTime";
import { ADULT_AGE, CONSENT_KINDS, KIND_LABELS, PHOTO_JUDGING, PHOTO_PUBLICITY, RELATION_LABELS, WAIVER, consentHash, consentStatus, consentText, signingAge } from "@/lib/consent";
import { METHOD_LABELS, STATE_LABELS, STATE_TONES } from "@/lib/consent-display";
import { ContestantAwards, DROP_HIGH_LOW_NOTE, TieMarks, awardsFor, droppedNote } from "@/components/results/awards";
import { Badge, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Contestant" };

const ORDER = [{ sortOrder: "asc" }, { id: "asc" }];

export default async function ContestantDetail({ params }) {
  const { id, cid } = await params;
  const { pageant } = await requireDirector(id);

  const contestant = await db.contestant.findFirst({
    where: { id: cid, pageantId: id },
    include: {
      user: { select: { name: true, email: true } },
      consents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      ageGroup: true,
      answers: true,
      events: { select: { eventId: true } },
      scores: { select: { judgeId: true, criterionId: true, value: true } },
      checklistTicks: { select: { judgeId: true, checklistItemId: true } },
      feedback: {
        where: { comment: { not: "" } },
        orderBy: { judge: { createdAt: "asc" } },
        include: { judge: { include: { user: { select: { name: true } } } } },
      },
    },
  });
  if (!contestant) notFound();

  const [questions, divisions, judges, { rows, events, awards, dropHighLow }] = await Promise.all([
    db.question.findMany({ where: { pageantId: id }, orderBy: ORDER }),
    db.ageGroup.findMany({ where: { pageantId: id }, orderBy: ORDER }),
    db.judge.findMany({ where: { pageantId: id }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    loadResults(id),
  ]);

  // An account holder may be a parent, so their email isn't the contestant's name.
  const name = contestant.displayName || "Unnamed contestant";
  const enteredEventIds = contestant.events.map((e) => e.eventId);
  const result = rows.find((r) => r.contestant.id === cid);
  const awardPlacements = result ? awardsFor(awards, cid) : [];
  const answers = new Map(contestant.answers.map((a) => [a.questionId, a.value]));
  const key = (judgeId, itemId) => `${judgeId}:${itemId}`;
  const scores = new Map(contestant.scores.map((s) => [key(s.judgeId, s.criterionId), s.value]));
  const ticks = new Set(contestant.checklistTicks.map((t) => key(t.judgeId, t.checklistItemId)));
  const { compulsory, optional } = categoriesForContestant(events, { ageGroupId: contestant.ageGroupId, enteredEventIds });
  const sections = [...compulsory, ...optional];
  const optionalEvents = events
    .filter((e) => e.kind === OPTIONAL)
    .map(({ id, name, description, allAgeGroups, ageGroupIds }) => ({ id, name, description, allAgeGroups, ageGroupIds }));
  const range = contestant.ageGroup ? formatAgeRange(contestant.ageGroup) : "";
  const age = contestant.dateOfBirth ? ageOn(contestant.dateOfBirth, eligibilityDate(pageant)) : null;

  // Consent (ROADMAP item 12): the current answer of each kind, and every record ever made.
  const hasPhoto = Boolean(contestant.photoKey);
  const consent = consentStatus(contestant.consents, pageant, { hasPhoto });
  const currentHash = Object.fromEntries(CONSENT_KINDS.map((k) => [k, consentHash(consentText(k, pageant))]));
  const kindsShown = [WAIVER, PHOTO_JUDGING, PHOTO_PUBLICITY];
  const stateOf = { [WAIVER]: consent.waiver, [PHOTO_JUDGING]: consent.photoJudging, [PHOTO_PUBLICITY]: consent.photoPublicity };
  const photoFlag =
    (hasPhoto || pageant.requirePhoto) && consent.photoJudging !== "agreed"
      ? hasPhoto
        ? "This contestant has a photo, but no one has agreed to its use for judging. Record paper consent below, or remove the photo."
        : "This pageant requires a photo, and no one has agreed yet to a photo being used for judging."
      : null;
  const signerDefault = contestant.userId ? contestant.user?.name ?? "" : contestant.guardianName;

  return (
    <div className="grid gap-6">
      <Link href={`/manage/${id}/people`} className="inline-flex min-h-11 items-center text-sm text-plum-700 hover:underline">
        ← All contestants
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={name} className="lg:col-span-2">
          <div className="mb-5 border-b border-stone-100 pb-5">
            <PhotoUploader
              uploadAction={uploadContestantPhoto.bind(null, id, cid)}
              removeAction={removeContestantPhoto.bind(null, id, cid)}
              url={photoUrl(contestant)}
              name={name}
              hint="Judges see this photo while scoring. As director you can replace it any time, for example with a photo taken at check-in."
            />
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-stone-500">{contestant.userId ? "Account holder" : "Registered by"}</dt>
              <dd className="break-words">
                {contestant.userId ? (
                  <>
                    {contestant.user?.name || "No name"}
                    <span className="block break-all text-xs text-stone-500">{contestant.user?.email}</span>
                    <span className="block text-xs text-stone-500">
                      {contestant.holderRelation ? RELATION_LABELS[contestant.holderRelation] : "Relation not given yet"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-stone-500">Walk-in (no account)</span>
                    <span className="block text-xs text-stone-500">
                      {contestant.guardianName ? `Parent or guardian: ${contestant.guardianName}` : "No parent or guardian named"}
                    </span>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">Division</dt>
              <dd>
                {contestant.ageGroup ? contestant.ageGroup.name : <span className="text-stone-500">No division</span>}
                {range && <span className="block text-xs text-stone-500">{range}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">Status</dt>
              <dd>{contestant.registeredAt ? <Badge tone="green">Registered</Badge> : <Badge tone="amber">Not submitted</Badge>}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Date of birth</dt>
              <dd>{contestant.dateOfBirth ? formatDate(contestant.dateOfBirth) : "—"}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Age on event day</dt>
              <dd>{age ?? "—"}</dd>
            </div>
          </dl>
          <div className="mt-5 border-t border-stone-100 pt-5">
            <ContestantAdminForm
              action={updateContestant.bind(null, id, cid)}
              contestant={{
                contestantNumber: contestant.contestantNumber,
                ageGroupId: contestant.ageGroupId,
                walkIn: !contestant.userId,
                guardianName: contestant.guardianName,
              }}
              divisions={divisions.map(({ id, name, minAge, maxAge }) => ({ id, name, minAge, maxAge }))}
              optionalEvents={optionalEvents}
              enteredEventIds={enteredEventIds}
            />
          </div>
        </Panel>

        <Panel title="Standing">
          {result ? (
            <div className="text-sm">
              <p className="font-display text-4xl text-plum-800">#{result.rank}</p>
              <p className="text-stone-600">in {contestant.ageGroup?.name ?? "No division"}</p>
              {(result.tied || result.tieBrokenBy) && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <TieMarks tied={result.tied} tieBrokenBy={result.tieBrokenBy} />
                  {result.tied && <span className="text-xs text-stone-500">Still level after the tie-breaks. You decide.</span>}
                </div>
              )}
              <p className="mt-3">
                {result.totalPoints} of {result.totalPossible} points ({result.percent}%)
              </p>
              <p className="text-xs text-stone-500">{Math.round(result.completeness * 100)}% of scores entered</p>
              {result.outOfRange > 0 && (
                <p className="mt-2 text-xs text-amber-700">
                  {result.outOfRange} score(s) don't fit their category's current range and need to be scored again.
                </p>
              )}
              {awardPlacements.length > 0 && (
                <div className="mt-3 border-t border-stone-100 pt-3">
                  <p className="mb-1 font-medium text-stone-700">Awards</p>
                  <ContestantAwards placements={awardPlacements} />
                  {awardPlacements.some((p) => p.winner.tieBrokenBy) && (
                    <ul className="mt-1 text-xs text-stone-500">
                      {awardPlacements
                        .filter((p) => p.winner.tieBrokenBy)
                        .map((p) => (
                          <li key={p.award.id}>
                            {p.award.name}: placed on {p.winner.tieBrokenBy} tie-break
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )}
              {dropHighLow && <p className="mt-3 text-xs text-stone-500">{DROP_HIGH_LOW_NOTE}</p>}
              {result.optional.length > 0 && (
                <ul className="mt-3 grid gap-1 border-t border-stone-100 pt-3">
                  {result.optional.map((o) => (
                    <li key={o.eventId} className="flex justify-between gap-2">
                      <span>{o.name}</span>
                      <span className="tabular-nums text-stone-600">{o.percent}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-sm text-stone-500">Not ranked until registration is submitted.</p>
          )}
          <div className="mt-5 border-t border-stone-100 pt-4">
            <RemoveButton
              action={removeContestant.bind(null, id, cid)}
              confirm="Remove this contestant from the pageant? Their registration, photo, scores and feedback will be deleted."
              label="Remove from pageant"
            />
          </div>
        </Panel>
      </div>

      <Panel
        title="Consent"
        description="Waiver and photo consent. Every answer is kept, with the exact wording it was given for."
      >
        <div className="grid gap-5">
          {photoFlag && <Notice tone="amber">{photoFlag}</Notice>}
          <ul className="grid gap-2 sm:grid-cols-3">
            {kindsShown.map((kind) => {
              const state = stateOf[kind];
              const latest = consent.latest[kind];
              return (
                <li key={kind} className="rounded-lg border border-stone-200 p-3 text-sm">
                  <p className="font-medium text-stone-800">{KIND_LABELS[kind]}</p>
                  <p className="mt-1">
                    <Badge tone={STATE_TONES[state]}>{STATE_LABELS[state]}</Badge>
                  </p>
                  {latest && state !== "none" && (
                    <p className="mt-1 text-xs text-stone-500">
                      {latest.signedName} · {METHOD_LABELS[latest.method] ?? latest.method} ·{" "}
                      <LocalTime value={latest.createdAt} format="date" />
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {!consent.complete && contestant.registeredAt && (
            <p className="text-sm text-amber-800">
              Something registration needs is missing or out of date. Account holders are asked again when they edit
              their registration; for a paper form, record it below.
            </p>
          )}

          <section>
            <h3 className="text-sm font-semibold text-stone-900">History</h3>
            {contestant.consents.length ? (
              <ul className="mt-2 divide-y divide-stone-100 rounded-lg border border-stone-200">
                {contestant.consents.map((r) => {
                  const earlier = r.textHash !== currentHash[r.kind];
                  return (
                    <li key={r.id} className="px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-stone-800">{KIND_LABELS[r.kind] ?? r.kind}</span>
                        <Badge tone={r.granted ? "green" : "red"}>{r.granted ? "Agreed" : "Declined"}</Badge>
                        {earlier && <Badge tone="amber">Earlier wording</Badge>}
                        <span className="text-xs text-stone-500">
                          <LocalTime value={r.createdAt} />
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-600">
                        Signed by {r.signedName} ({RELATION_LABELS[r.relation] ?? r.relation}) ·{" "}
                        {METHOD_LABELS[r.method] ?? r.method}
                        {r.recordedByName ? `, recorded by ${r.recordedByName}` : ""}
                      </p>
                      <details className="text-xs text-stone-500">
                        <summary className="inline-flex min-h-11 cursor-pointer items-center">Wording agreed to</summary>
                        <p className="whitespace-pre-wrap rounded bg-stone-50 p-2 text-stone-700">{r.text}</p>
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-stone-500">No consent recorded yet.</p>
            )}
          </section>

          <section className="border-t border-stone-100 pt-4">
            <h3 className="text-sm font-semibold text-stone-900">Record a paper form</h3>
            <p className="mb-3 mt-0.5 text-sm text-stone-500">
              For consent given on a signed paper form, for example at check-in.
            </p>
            <PaperConsentForm
              action={recordPaperConsent.bind(null, id, cid)}
              adult={(signingAge(contestant.dateOfBirth) ?? -1) >= ADULT_AGE}
              hasWaiver={Boolean(consentText(WAIVER, pageant))}
              waiverHash={consentHash(consentText(WAIVER, pageant))}
              defaultSigner={signerDefault}
            />
          </section>
        </div>
      </Panel>

      <Panel title="Bio">
        {questions.length ? (
          <dl className="grid gap-4">
            {questions.map((q) => (
              <div key={q.id}>
                <dt className="text-sm font-medium text-stone-700">{q.prompt}</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-sm text-stone-900">
                  {answers.get(q.id) || <span className="text-stone-400">No answer</span>}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-stone-500">This pageant has no bio questions.</p>
        )}
      </Panel>

      {sections.length === 0 && (
        <Panel title="Scores">
          <p className="text-sm text-stone-500">No categories apply to this contestant yet.</p>
        </Panel>
      )}

      {sections.map((event) => {
        const isOptional = event.kind === OPTIONAL;
        const feedback = contestant.feedback.filter((f) => f.eventId === event.id);
        const eventResult = (isOptional ? result?.optional : result?.categories)?.find((e) => e.eventId === event.id);
        const description = eventResult
          ? isOptional
            ? `Optional event · ${eventResult.percent}%`
            : `${eventResult.points} of ${eventResult.weight} points (${eventResult.percent}%)`
          : isOptional
            ? "Optional event"
            : `${event.weight}% of total`;
        return (
          <Panel key={event.id} title={event.name} description={description}>
            {event.criteria.length && judges.length ? (
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-5 py-2 font-medium">Score</th>
                      {judges.map((j) => (
                        <th key={j.id} className="px-3 py-2 font-medium">
                          {j.user.name}
                        </th>
                      ))}
                      <th className="px-5 py-2 font-medium">Average</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {event.criteria.map((c) => {
                      const scale = scaleOf(c);
                      const criterionResult = eventResult?.criteria.find((x) => x.criterionId === c.id);
                      const avg = criterionResult?.average;
                      const dropNote = droppedNote(criterionResult);
                      return (
                        <tr key={c.id}>
                          <td className="px-5 py-2">
                            {c.name}{" "}
                            <span className="text-xs text-stone-400">
                              {shortScale(scale)}
                              {event.criteria.length > 1 && c.weight !== 1 && ` × ${c.weight}`}
                            </span>
                          </td>
                          {judges.map((j) => {
                            const value = scores.get(key(j.id, c.id));
                            const bad = value != null && !isValidScore(value, scale);
                            return (
                              <td
                                key={j.id}
                                className={`px-3 py-2 tabular-nums ${bad ? "font-medium text-amber-700" : ""}`}
                                title={bad ? "Doesn't fit the current range. Needs scoring again." : undefined}
                              >
                                {value ?? <span className="text-stone-300">—</span>}
                                {bad && " !"}
                              </td>
                            );
                          })}
                          <td className="px-5 py-2 font-medium tabular-nums">
                            {avg ?? "—"}
                            {dropNote && <span className="block text-xs font-normal text-stone-500">{dropNote}</span>}
                          </td>
                        </tr>
                      );
                    })}
                    {event.checklist.map((item) => (
                      <tr key={item.id} className="text-stone-600">
                        <td className="px-5 py-2 text-xs">{item.label}</td>
                        {judges.map((j) => (
                          <td key={j.id} className="px-3 py-2">
                            {ticks.has(key(j.id, item.id)) ? (
                              <span className="text-emerald-700" aria-label="Ticked">
                                ✓
                              </span>
                            ) : (
                              <span className="text-stone-300" aria-label="Not ticked">
                                —
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="px-5 py-2" />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-stone-500">No scores or judges yet.</p>
            )}
            {feedback.length > 0 && (
              <div className="mt-4 grid gap-3 border-t border-stone-100 pt-4">
                {feedback.map((f) => (
                  <blockquote key={f.id} className="rounded-lg bg-stone-50 p-3 text-sm">
                    <p className="whitespace-pre-wrap text-stone-800">{f.comment}</p>
                    <footer className="mt-1 text-xs text-stone-500">{f.judge.user.name}</footer>
                  </blockquote>
                ))}
              </div>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
