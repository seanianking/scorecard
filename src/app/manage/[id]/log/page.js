import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/access";
import { AUDIT, contestantLabel } from "@/lib/audit";
import { loadJudges } from "@/lib/sheet-store";
import LocalTime from "@/components/manage/AuditLogTime";
import { Badge, ButtonLink, EmptyState, Field, Panel, Select } from "@/components/ui";

export const metadata = { title: "Change log" };

const PAGE_SIZE = 50;
const LONG_TEXT = 120;

const ACTION_TONES = {
  SCORE_CLEARED: "amber",
  JUDGE_REOPENED: "amber",
  CLOSED_WITHOUT_ALL_SUBMITTED: "red",
  JUDGE_SUBMITTED: "green",
  RESULTS_SIGNED_OFF: "green",
  RESULTS_PUBLISHED: "plum",
  RESULTS_UNPUBLISHED: "plum",
  STATUS_CHANGED: "plum",
};

/** A single query-string value, or "" (Next.js gives arrays for repeated keys). */
const one = (value) => (typeof value === "string" ? value : "");

/** A before or after value: "(blank)" when empty, collapsible when long. */
function Value({ text }) {
  if (!text) return <span className="italic text-stone-400">(blank)</span>;
  if (text.length <= LONG_TEXT && !text.includes("\n")) {
    return <span className="whitespace-pre-wrap break-words text-stone-800">{text}</span>;
  }
  return (
    <details className="group min-w-0">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-stone-800">
        <span className="min-w-0 truncate group-open:hidden">{text.slice(0, 80)}…</span>
        <span className="flex-none text-xs font-medium text-plum-700 underline">
          <span className="group-open:hidden">Show all</span>
          <span className="hidden group-open:inline">Show less</span>
        </span>
      </summary>
      <p className="whitespace-pre-wrap break-words text-stone-800">{text}</p>
    </details>
  );
}

function Pager({ base, filters, page, pages }) {
  if (pages <= 1) return null;
  const href = (p) => {
    const q = new URLSearchParams({ ...filters, ...(p > 1 && { page: String(p) }) });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      {page > 1 ? (
        <ButtonLink href={href(page - 1)} variant="secondary">
          ← Newer
        </ButtonLink>
      ) : (
        <span />
      )}
      <span className="text-sm text-stone-500">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <ButtonLink href={href(page + 1)} variant="secondary">
          Older →
        </ButtonLink>
      ) : (
        <span />
      )}
    </nav>
  );
}

const DIRECTOR_ONLY_ACTIONS = ["CONSENT_RECORDED"];

export default async function ChangeLogPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  // Directors and tabulators can read the log; nothing here changes anything.
  const { role } = await requireStaff(id);
  // Paper consent entries name a child's guardian and their answers; tabulators don't see them
  // (the same rule as the consent pages, which are director only).
  const hidden = role === "DIRECTOR" ? [] : DIRECTOR_ONLY_ACTIONS;

  const [judges, contestants] = await Promise.all([
    loadJudges(id),
    db.contestant.findMany({
      where: { pageantId: id },
      orderBy: [{ contestantNumber: "asc" }, { createdAt: "asc" }],
      select: { id: true, contestantNumber: true, displayName: true },
    }),
  ]);

  // Only accept filter values that belong to this pageant; anything else is ignored.
  const judgeId = judges.some((j) => j.id === one(query.judge)) ? one(query.judge) : "";
  const contestantId = contestants.some((c) => c.id === one(query.contestant)) ? one(query.contestant) : "";
  const action = Object.hasOwn(AUDIT, one(query.action)) && !hidden.includes(one(query.action)) ? one(query.action) : "";
  const filters = { judge: judgeId, contestant: contestantId, action };
  const filtered = Boolean(judgeId || contestantId || action);

  const where = {
    pageantId: id,
    ...(judgeId && { judgeId }),
    ...(contestantId && { contestantId }),
    ...(action ? { action } : hidden.length ? { action: { notIn: hidden } } : {}),
  };
  const total = await db.auditEntry.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt(one(query.page), 10);
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  const rows = await db.auditEntry.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  // Event codes are sign-in secrets. Entries are no longer written with them, but older ones were,
  // so hide any code-shaped value in PIN sign-in entries from everyone who reads the log.
  const hideCode = (value) => (/^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(value ?? "") ? "on" : value);
  const entries = rows.map((e) =>
    e.action === "PIN_SIGNIN_CHANGED" ? { ...e, before: hideCode(e.before), after: hideCode(e.after) } : e,
  );

  const base = `/manage/${id}/log`;

  return (
    <div className="grid gap-6">
      <div>
        <h2 className="font-display text-2xl text-stone-900">Change log</h2>
        <p className="text-sm text-stone-600">
          Every score, comment and checklist change, and every step the director takes, with who did it and when.
          Entries can&rsquo;t be edited or removed.
        </p>
      </div>

      <Panel>
        <form method="get" action={base} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <Field label="Judge">
            <Select name="judge" defaultValue={judgeId}>
              <option value="">All judges</option>
              {judges.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name || "Unnamed judge"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Contestant">
            <Select name="contestant" defaultValue={contestantId}>
              <option value="">All contestants</option>
              {contestants.map((c) => (
                <option key={c.id} value={c.id}>
                  {contestantLabel(c) || "Unnamed contestant"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type of change">
            <Select name="action" defaultValue={action}>
              <option value="">All changes</option>
              {Object.entries(AUDIT).filter(([key]) => !hidden.includes(key)).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-plum-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-plum-800"
            >
              Show
            </button>
            {filtered && (
              <ButtonLink href={base} variant="secondary">
                Clear filters
              </ButtonLink>
            )}
          </div>
        </form>
      </Panel>

      {total === 0 ? (
        <EmptyState title={filtered ? "No changes match these filters" : "No changes yet"}>
          {filtered ? "Try a different judge, contestant or type of change." : "Changes appear here as judges score and you run the pageant."}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-stone-500">
            {total === 1 ? "1 change" : `${total.toLocaleString("en-US")} changes`}, newest first
          </p>
          <Panel>
            <ol className="-my-4 divide-y divide-stone-100">
              {entries.map((e) => (
                <li key={e.id} className="grid gap-1.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Badge tone={ACTION_TONES[e.action] ?? "neutral"}>{AUDIT[e.action] ?? e.action}</Badge>
                    {e.subject && <span className="font-medium text-stone-900">{e.subject}</span>}
                  </div>
                  {(e.before || e.after) && (
                    <div className="grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start sm:gap-3">
                      <div className="min-w-0">
                        <span className="sr-only">Before: </span>
                        <Value text={e.before} />
                      </div>
                      <span aria-hidden className="text-stone-400">
                        →
                      </span>
                      <div className="min-w-0">
                        <span className="sr-only">After: </span>
                        <Value text={e.after} />
                      </div>
                    </div>
                  )}
                  {e.reason && (
                    <div className="text-sm text-stone-700">
                      <span className="font-medium">Reason: </span>
                      <Value text={e.reason} />
                    </div>
                  )}
                  <p className="text-xs text-stone-500">
                    <LocalTime value={e.createdAt.toISOString()} /> · {e.actorName || "System"}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
          <Pager base={base} filters={filters} page={page} pages={pages} />
        </>
      )}
    </div>
  );
}
