import Link from "next/link";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { eligibilityDate, formatAgeRange, formatDate } from "@/lib/age";
import { consentText, WAIVER } from "@/lib/consent";
import { photoUrl } from "@/lib/photos";
import { OPTIONAL } from "@/lib/sheet";
import { loadCategories, loadRoster } from "@/lib/sheet-store";
import { registerWalkIn } from "@/app/actions/walkin";
import { removeContestantInPlace } from "@/app/actions/people";
import ContestantPhoto from "@/components/ContestantPhoto";
import RegisterWalkIn from "@/components/manage/RegisterWalkIn";
import { RemoveButton } from "@/components/manage/PeopleEditors";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Register" };

const ORDER = [{ sortOrder: "asc" }, { id: "asc" }];

export default async function RegisterPage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);

  const [categories, { divisions, contestants }, questions] = await Promise.all([
    loadCategories(id),
    loadRoster(id),
    db.question.findMany({ where: { pageantId: id }, orderBy: ORDER }),
  ]);
  const optionalEvents = categories
    .filter((e) => e.kind === OPTIONAL)
    .map(({ id, name, description, allAgeGroups, ageGroupIds }) => ({ id, name, description, allAgeGroups, ageGroupIds }));
  const eventNames = new Map(optionalEvents.map((e) => [e.id, e.name]));
  const closed = pageant.status === "COMPLETE";
  const asOf = eligibilityDate(pageant);

  // Stage order: divisions in setup order, then anyone without a division.
  const groups = [
    ...divisions.map((d) => ({ key: d.id, name: d.name, range: formatAgeRange(d), members: [] })),
    { key: "none", name: "No division", range: "", members: [] },
  ];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const c of contestants) (byKey.get(c.ageGroupId) ?? byKey.get("none")).members.push(c);
  const shown = groups.filter((g) => g.members.length);

  return (
    <div className="grid gap-6">
      <Panel
        title="Register a contestant"
        description="For walk-ins and anyone registering at the desk. They don't need an account; you can add a photo once they're registered."
      >
        {closed ? (
          <Notice tone="amber">This pageant is complete, so no one else can be registered.</Notice>
        ) : !divisions.length ? (
          <Notice tone="amber">
            Add at least one division before registering contestants.{" "}
            <Link href={`/manage/${id}/age-groups`} className="font-medium underline">
              Go to Divisions
            </Link>
          </Notice>
        ) : (
          <>
            {pageant.status === "JUDGING" && (
              <div className="mb-4">
                <Notice tone="amber">
                  Judging has started. Judges' score sheets will ask them to refresh so new contestants appear.
                </Notice>
              </div>
            )}
            {!pageant.eventDate && divisions.some((d) => d.minAge != null || d.maxAge != null) && (
              <p className="mb-4 text-xs text-stone-500">
                Ages are worked out as of today ({formatDate(asOf)}). Set an event date on the Overview tab to use that
                day instead.
              </p>
            )}
            <RegisterWalkIn
              pageantId={id}
              action={registerWalkIn.bind(null, id)}
              divisions={divisions.map(({ id, name, minAge, maxAge }) => ({ id, name, minAge, maxAge }))}
              questions={questions.map(({ id, prompt, type, required }) => ({ id, prompt, type, required, answer: "" }))}
              optionalEvents={optionalEvents}
              asOf={asOf.toISOString()}
              today={new Date().toISOString()}
              waiverText={consentText(WAIVER, pageant)}
              registered={Object.fromEntries(
                contestants.map((c) => [
                  c.id,
                  { name: c.displayName, number: c.contestantNumber, photoUrl: photoUrl(c) },
                ]),
              )}
            />
          </>
        )}
      </Panel>

      <Panel title={`Registered contestants (${contestants.length})`}>
        {shown.length ? (
          <div className="grid gap-6">
            {shown.map((g) => (
              <section key={g.key}>
                <h3 className="flex flex-wrap items-baseline gap-2 font-semibold text-stone-900">
                  {g.name}
                  {g.range && <span className="text-xs font-normal text-stone-500">{g.range}</span>}
                  <span className="text-xs font-normal text-stone-500">· {g.members.length}</span>
                </h3>
                <ul className="mt-2 divide-y divide-stone-100 rounded-lg border border-stone-200">
                  {g.members.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      <span className="w-12 text-sm font-semibold tabular-nums text-stone-600">
                        {c.contestantNumber != null ? `#${c.contestantNumber}` : "—"}
                      </span>
                      <ContestantPhoto url={photoUrl(c)} name={c.displayName} size="sm" />
                      <Link
                        href={`/manage/${id}/contestants/${c.id}`}
                        className="inline-flex min-h-11 min-w-0 items-center font-medium text-plum-800 hover:underline"
                      >
                        {c.displayName || "Unnamed contestant"}
                      </Link>
                      {!c.userId && <Badge>Walk-in</Badge>}
                      {c.enteredEventIds.map((eventId) =>
                        eventNames.has(eventId) ? (
                          <Badge key={eventId} tone="plum">
                            {eventNames.get(eventId)}
                          </Badge>
                        ) : null,
                      )}
                      <div className="ml-auto">
                        <RemoveButton
                          action={removeContestantInPlace.bind(null, id, c.id)}
                          confirm={`Remove ${c.contestantNumber != null ? `#${c.contestantNumber} ` : ""}${
                            c.displayName || "this contestant"
                          }? Their registration, photo, scores and feedback will be deleted.`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState title="No one has registered yet">
            Contestants you register here, and those who register with an invite link, appear in this list.
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
