import Link from "next/link";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { toDateInput } from "@/lib/age";
import { STATUS_INFO } from "@/lib/constants";
import { setupChecks } from "@/lib/setup-checks";
import { COMPULSORY, OPTIONAL } from "@/lib/sheet";
import { loadCategories, loadJudgeStatuses } from "@/lib/sheet-store";
import { loadResults } from "@/lib/results";
import { deletePageant, setResultsPublished, setStatus, signOffResults, updatePageant } from "@/app/actions/pageants";
import PageantForm from "@/components/manage/PageantForm";
import SignOffBox from "@/components/manage/SignOffBox";
import { DeletePageant, PublishControl, StatusControl } from "@/components/manage/OverviewControls";
import { Badge, ButtonLink, Notice, Panel } from "@/components/ui";

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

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

export default async function ManageOverview({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const showSync = pageant.status === "JUDGING" || pageant.status === "COMPLETE";

  const [events, divisions, questions, registered, pendingContestants, judges, quickComments] = await Promise.all([
    loadCategories(id),
    db.ageGroup.findMany({ where: { pageantId: id }, select: { id: true, name: true } }),
    db.question.count({ where: { pageantId: id } }),
    db.contestant.count({ where: { pageantId: id, registeredAt: { not: null } } }),
    db.contestant.count({ where: { pageantId: id, registeredAt: null } }),
    db.judge.findMany({
      where: { pageantId: id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        lastSyncedAt: true,
        submittedAt: true,
        user: { select: { name: true } },
        _count: { select: { scores: true, feedback: { where: { comment: { not: "" } } } } },
      },
    }),
    // The general list judges see in every category; category comments are counted on the Categories tab.
    db.quickComment.count({ where: { pageantId: id, eventId: null } }),
  ]);

  const { errors, warnings, totalWeight } = setupChecks({ events, divisions });
  const compulsory = events.filter((e) => e.kind === COMPULSORY);
  const optional = events.filter((e) => e.kind === OPTIONAL);
  const categoriesDetail = [
    plural(compulsory.length, "category", "categories"),
    compulsory.length ? `weights total ${totalWeight}%` : null,
    optional.length ? plural(optional.length, "optional event") : null,
  ]
    .filter(Boolean)
    .join(", ");

  const checklist = [
    { done: divisions.length > 0, label: "Set up divisions", detail: plural(divisions.length, "division"), href: "age-groups" },
    { done: questions > 0, label: "Write bio questions", detail: plural(questions, "question"), href: "questions" },
    { done: compulsory.length > 0 && errors.length === 0, label: "Set up categories and weights", detail: categoriesDetail, href: "events" },
    {
      done: quickComments > 0,
      label: "Review quick comments for judges",
      detail: `${plural(quickComments, "general comment")}; each category can have its own canned comments too`,
      href: "comments",
    },
    { done: judges.length > 0, label: "Invite judges", detail: plural(judges.length, "judge"), href: "people" },
    {
      done: registered > 0,
      label: "Invite contestants",
      detail: `${registered} registered${pendingContestants ? `, ${pendingContestants} still signing up` : ""}`,
      href: "people",
    },
    {
      done: registered > 0,
      label: "Register walk-ins",
      detail: "Optional: staff can register contestants who don't have an account",
      href: "register",
    },
  ];

  const now = Date.now();
  // Same rules as closing judging: judges with nothing to score don't count, and a judge who
  // submitted before more work was added to their sheet is waited on again.
  const statuses = pageant.status === "JUDGING" ? await loadJudgeStatuses(id) : [];
  const required = statuses.filter((s) => s.total > 0);
  const submission = {
    total: required.length,
    waiting: statuses
      .filter((s) => s.waiting)
      .map((s) => `${s.judge.name || "Unnamed judge"}${s.needsReopen ? " (reopen them: new scores were added)" : ""}`),
  };

  // Before sign-off, warn about any scores that don't fit their category's range.
  let outOfRange = 0;
  if (pageant.status === "COMPLETE" && !pageant.signedOffAt) {
    const { rows } = await loadResults(id);
    outOfRange = rows.reduce((sum, r) => sum + r.outOfRange + r.optional.reduce((s, o) => s + o.outOfRange, 0), 0);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="grid gap-6 lg:col-span-2 content-start">
        <Panel title="Pageant status" description={STATUS_INFO[pageant.status].help}>
          <StatusControl
            status={pageant.status}
            action={setStatus.bind(null, id)}
            submission={submission}
            signedOff={Boolean(pageant.signedOffAt)}
            published={pageant.resultsPublished}
          />
          {pageant.status === "COMPLETE" && (
            <div className="mt-5 grid gap-4 border-t border-stone-100 pt-5">
              <SignOffBox
                action={signOffResults.bind(null, id)}
                signedOffAt={pageant.signedOffAt?.toISOString() ?? null}
                signedOffName={pageant.signedOffName}
                outOfRange={outOfRange}
                resultsHref={`/manage/${id}/results`}
              />
              <div className="flex flex-wrap items-center gap-3">
                <PublishControl
                  published={pageant.resultsPublished}
                  signedOff={Boolean(pageant.signedOffAt)}
                  action={setResultsPublished.bind(null, id)}
                />
                {pageant.resultsPublished && <Badge tone="green">Results visible to contestants</Badge>}
              </div>
            </div>
          )}
        </Panel>

        {(errors.length > 0 || warnings.length > 0) && (
          <div className="grid gap-3">
            {errors.length > 0 && (
              <Notice tone="red">
                <p className="font-medium">
                  {showSync ? "Fix these setup problems:" : "Fix these before judging can start:"}
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Notice>
            )}
            {warnings.length > 0 && (
              <Notice tone="amber">
                <p className="font-medium">Worth checking:</p>
                <ul className="mt-1 list-disc pl-5">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <p className="mt-2">
                  <Link href={`/manage/${id}/events`} className="font-medium underline">
                    Go to Categories
                  </Link>
                </p>
              </Notice>
            )}
          </div>
        )}

        {showSync && (
          <Panel
            title="Judges"
            actions={
              judges.length > 0 && (
                <ButtonLink href={`/manage/${id}/scoring`} variant="secondary">
                  Open scoring grid
                </ButtonLink>
              )
            }
            description={
              pageant.status === "JUDGING"
                ? "Judges' tablets send scores automatically. The Scoring tab shows a live grid of who has scored whom."
                : "Judging is closed."
            }
          >
            {judges.length ? (
              <ul className="-my-2 divide-y divide-stone-100">
                {judges.map((j) => (
                  <li key={j.id} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex flex-wrap items-center gap-2 font-medium text-stone-800">
                      {j.user.name}
                      {j.submittedAt ? <Badge tone="green">Submitted</Badge> : pageant.status === "JUDGING" && <Badge>Still scoring</Badge>}
                    </span>
                    <span className="text-sm text-stone-500">
                      {j.lastSyncedAt ? `Last sent scores ${timeAgo(j.lastSyncedAt, now)}` : "Hasn't sent scores yet"}
                      {" · "}
                      {plural(j._count.scores, "score")}, {plural(j._count.feedback, "comment")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-500">
                No judges yet.{" "}
                <Link href={`/manage/${id}/people`} className="text-plum-700 hover:underline">
                  Invite judges
                </Link>
              </p>
            )}
          </Panel>
        )}

        <Panel title="Details">
          <PageantForm
            action={updatePageant.bind(null, id)}
            pageant={{ ...pageant, eventDateInput: toDateInput(pageant.eventDate) }}
            showSuccess
          />
        </Panel>
      </div>

      <div className="grid gap-6 content-start">
        <Panel title="Setup checklist">
          <ul className="flex flex-col gap-1">
            {checklist.map((item) => (
              <li key={item.label}>
                <Link
                  href={`/manage/${id}/${item.href}`}
                  className="-mx-2 flex min-h-11 items-start gap-3 rounded-md px-2 py-1.5 hover:bg-stone-50"
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs ${
                      item.done ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-400"
                    }`}
                  >
                    {item.done ? "✓" : "·"}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-stone-800">{item.label}</span>
                    <span className="block text-xs text-stone-500">{item.detail}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Danger zone">
          <p className="mb-3 text-sm text-stone-600">Deleting a pageant removes all of its data permanently.</p>
          <DeletePageant action={deletePageant.bind(null, id)} name={pageant.name} />
        </Panel>
      </div>
    </div>
  );
}
