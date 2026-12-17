import Link from "next/link";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { ageOn, eligibilityDate, formatAgeRange } from "@/lib/age";
import { photoUrl } from "@/lib/photos";
import { consentStatus } from "@/lib/consent";
import { consentBadges, consentsByContestant } from "@/lib/consent-display";
import { describeAssignment, judgeProgress, judgesFor } from "@/lib/assignments";
import { contestantLabel, resultsLocked } from "@/lib/audit";
import { OPTIONAL, scoresContestantIn } from "@/lib/sheet";
import { loadCategories, loadJudges, loadRoster, loadSections } from "@/lib/sheet-store";
import ContestantPhoto from "@/components/ContestantPhoto";
import { createInvite, removeJudge, revokeInvite, setJudgeAssignment } from "@/app/actions/people";
import { CreateInvite, LocalTime, RemoveButton, RevokeInvite } from "@/components/manage/PeopleEditors";
import { JudgeAssignmentEditor } from "@/components/manage/JudgeAssignment";
import { CopyButton } from "@/components/forms";
import { INVITE_ROLES } from "@/lib/constants";
import { formatEventCode, LOCKOUT_WINDOW_MS, lockoutState, minutesUntil } from "@/lib/pin";
import {
  addPinJudge,
  clearPinLockout,
  disablePinSignIn,
  enablePinSignIn,
  regenerateEventCode,
  resetJudgePin,
} from "@/app/actions/pin";
import {
  PinAddJudge,
  PinJoinUrl,
  PinReset,
  PinSignInControls,
  PinUnlockButton,
} from "@/components/manage/PinSignIn";
import TabulatorsPanel from "@/components/manage/TabulatorsPanel";
import TabletUnlockPanel from "@/components/manage/TabletUnlockPanel";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Contestants & judges" };

const ROLE_TONES = { JUDGE: "amber", TABULATOR: "plum" };
// Short form for badges ("Tabulator (sees scoring…)" -> "Tabulator").
const roleLabel = (role) => (INVITE_ROLES[role] ?? role).replace(/\s*\(.*\)$/, "");

function inviteState(invite) {
  if (invite.revokedAt) return { label: "Revoked", tone: "red", active: false };
  if (invite.singleUse && invite.uses > 0) return { label: "Used", tone: "green", active: false };
  return { label: invite.singleUse ? "Unused" : `Reusable · ${invite.uses} joined`, tone: "plum", active: true };
}

export default async function PeoplePage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);

  const [invites, contestants, judges, categories, { divisions, contestants: roster }, consents] = await Promise.all([
    db.invite.findMany({ where: { pageantId: id }, orderBy: { createdAt: "desc" } }),
    db.contestant.findMany({
      where: { pageantId: id },
      include: { ageGroup: true, user: { select: { email: true } } },
      orderBy: [{ contestantNumber: "asc" }, { createdAt: "asc" }],
    }),
    loadJudges(id),
    loadCategories(id),
    loadRoster(id),
    // Every consent record in the pageant, in one query, for the badges in the contestant list.
    db.consent.findMany({
      where: { contestant: { pageantId: id } },
      select: { id: true, contestantId: true, kind: true, granted: true, textHash: true, method: true, createdAt: true },
    }),
  ]);
  const consentsOf = consentsByContestant(consents);

  // PIN sign-in (ROADMAP item 6): which judges are PIN-only, and who is locked out after wrong PINs.
  const now = Date.now();
  const [pinRows, recentFailures] = await Promise.all([
    db.judge.findMany({
      where: { pageantId: id },
      select: { id: true, pinHash: true, pinFailuresResetAt: true, user: { select: { email: true } } },
    }),
    db.pinAttempt.findMany({
      where: { pageantId: id, success: false, createdAt: { gt: new Date(now - LOCKOUT_WINDOW_MS) } },
      select: { judgeId: true, createdAt: true },
    }),
  ]);
  const pageantLock = lockoutState({
    pageantFailures: recentFailures.map((f) => f.createdAt),
    pageantResetAt: pageant.pinFailuresResetAt,
    now,
  });
  const pinInfo = new Map(
    pinRows.map((j) => {
      const pinOnly = j.user?.email == null;
      const lock = pinOnly
        ? lockoutState({
            judgeFailures: recentFailures.filter((f) => f.judgeId === j.id).map((f) => f.createdAt),
            judgeResetAt: j.pinFailuresResetAt,
            now,
          })
        : { locked: false };
      return [j.id, { pinOnly, hasPin: j.pinHash != null, locked: lock.locked }];
    }),
  );
  const unlock = clearPinLockout.bind(null, id);
  const addJudgeBlocked = resultsLocked(pageant)
    ? "This pageant is complete, so judges can't be added. Move it back to Judging on the Overview tab first."
    : null;
  const sectionsByJudge = new Map(
    await Promise.all(judges.map(async (j) => [j.id, await loadSections(j.id, id)])),
  );

  // Compulsory categories first, then optional events, for the assignment checkboxes.
  const assignable = [...categories.filter((e) => e.kind !== OPTIONAL), ...categories.filter((e) => e.kind === OPTIONAL)].map(
    (e) => ({ id: e.id, name: e.name, kind: e.kind }),
  );
  const divisionList = divisions.map((d) => ({ id: d.id, name: d.name }));

  // Contestant + category pairs that need scoring but no judge is assigned to.
  const uncovered = [];
  if (judges.length) {
    for (const c of roster) {
      for (const e of categories) {
        if (scoresContestantIn(e, c) && judgesFor(judges, e, c) === 0) uncovered.push({ contestant: c, event: e });
      }
    }
  }
  const UNCOVERED_SHOWN = 5;

  const registered = contestants.filter((c) => c.registeredAt);
  const asOf = eligibilityDate(pageant);
  const activeInvites = invites.filter((i) => inviteState(i).active);
  const pastInvites = invites.filter((i) => !inviteState(i).active);

  return (
    <div className="grid gap-6">
      <Panel
        title="Invite links"
        description="Send a link to a contestant or judge. They'll create an account (or sign in) and join this pageant."
      >
        {pageant.status !== "REGISTRATION" && (
          <div className="mb-4">
            <Notice tone="amber">
              Contestants can only accept invites while registration is open. Judge invites work until the
              pageant is complete.
            </Notice>
          </div>
        )}
        <CreateInvite action={createInvite.bind(null, id)} roles={INVITE_ROLES} />
        {activeInvites.length > 0 && (
          <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-100">
            {activeInvites.map((inv) => {
              const state = inviteState(inv);
              const path = `/invite/${inv.token}`;
              return (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Badge tone={ROLE_TONES[inv.role] ?? "neutral"}>{roleLabel(inv.role)}</Badge>
                  <span className="min-w-0 flex-1 text-sm text-stone-700">
                    {inv.label || <span className="text-stone-400">No label</span>}
                    <code className="ml-2 hidden truncate text-xs text-stone-400 md:inline">{path}</code>
                  </span>
                  <Badge tone={state.tone}>{state.label}</Badge>
                  <CopyButton text={path} />
                  <RevokeInvite action={revokeInvite.bind(null, id, inv.id)} />
                </li>
              );
            })}
          </ul>
        )}
        {pastInvites.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-stone-500">Used and revoked invites ({pastInvites.length})</summary>
            <ul className="mt-2 divide-y divide-stone-100">
              {pastInvites.map((inv) => {
                const state = inviteState(inv);
                return (
                  <li key={inv.id} className="flex items-center gap-3 py-2 text-stone-500">
                    <span className="flex-1">
                      {roleLabel(inv.role)}: {inv.label || "No label"}
                    </span>
                    <Badge tone={state.tone}>{state.label}</Badge>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </Panel>

      <Panel title={`Contestants (${registered.length} registered)`}>
        {contestants.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-2 font-medium">#</th>
                  <th className="px-5 py-2 font-medium">Name</th>
                  <th className="px-5 py-2 font-medium">Division</th>
                  <th className="px-5 py-2 font-medium">Age</th>
                  <th className="px-5 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {contestants.map((c) => (
                  <tr key={c.id} className="hover:bg-stone-50">
                    <td className="px-5 py-2.5 text-stone-500">{c.contestantNumber ?? "—"}</td>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-3">
                        <ContestantPhoto url={photoUrl(c)} name={c.displayName || "?"} size="sm" />
                        <div>
                          <Link href={`/manage/${id}/contestants/${c.id}`} className="font-medium text-plum-800 hover:underline">
                            {c.displayName || "Unnamed contestant"}
                          </Link>
                          <div className="text-xs text-stone-500">
                            {c.user?.email
                              ? `Account: ${c.user.email}`
                              : `Walk-in${c.guardianName ? ` · Guardian: ${c.guardianName}` : " (no account)"}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-2.5">
                      {c.ageGroup ? (
                        <>
                          {c.ageGroup.name}
                          {formatAgeRange(c.ageGroup) && (
                            <div className="text-xs text-stone-500">{formatAgeRange(c.ageGroup)}</div>
                          )}
                        </>
                      ) : (
                        <span className="text-stone-400">No division</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5">{c.dateOfBirth ? ageOn(c.dateOfBirth, asOf) : "—"}</td>
                    <td className="px-5 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {c.registeredAt ? <Badge tone="green">Registered</Badge> : <Badge tone="amber">Not submitted</Badge>}
                        {consentBadges(consentStatus(consentsOf.get(c.id) ?? [], pageant, { hasPhoto: Boolean(c.photoKey) }), {
                          registered: Boolean(c.registeredAt),
                        }).map((b) => (
                          <Badge key={b.label} tone={b.tone}>
                            {b.label}
                          </Badge>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No contestants yet">
            Create a contestant invite link above and share it, or register walk-ins on the{" "}
            <Link href={`/manage/${id}/register`} className="text-plum-700 underline">
              Register
            </Link>{" "}
            tab.
          </EmptyState>
        )}
      </Panel>

      <Panel
        title="Judge sign-in with a PIN"
        description="Judges don't need an email account. You give each judge a 6-digit PIN, and they sign in on their tablet with the event code."
      >
        {pageant.eventCode ? (
          <div className="grid gap-4">
            {pageantLock.locked && (
              <Notice tone="red">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-0 flex-1">
                    PIN sign-in is locked for every judge after too many wrong PINs. It unlocks by itself in{" "}
                    {minutesUntil(pageantLock.until, now)} minute{minutesUntil(pageantLock.until, now) === 1 ? "" : "s"}.
                    Tablets already signed in aren&rsquo;t affected.
                  </p>
                  <PinUnlockButton action={unlock} label="Unlock PIN sign-in" />
                </div>
              </Notice>
            )}
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Event code</p>
                <p className="font-mono text-4xl font-bold tracking-widest text-stone-900">
                  {formatEventCode(pageant.eventCode)}
                </p>
              </div>
              <div className="grid gap-1">
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Judges go to</p>
                <PinJoinUrl />
              </div>
            </div>
            <PinSignInControls
              enabled
              regenerateAction={regenerateEventCode.bind(null, id)}
              disableAction={disablePinSignIn.bind(null, id)}
            />
          </div>
        ) : (
          <div className="grid gap-3 text-sm text-stone-700">
            <p>
              Turn this on to let judges sign in without an email account. You add each judge by name and get a
              6-digit PIN to give them. On their tablet they go to <PinJoinUrl />, type the event code, pick their
              name and enter their PIN.
            </p>
            <div>
              <PinSignInControls enabled={false} enableAction={enablePinSignIn.bind(null, id)} />
            </div>
          </div>
        )}
        <div className="mt-6 border-t border-stone-100 pt-4">
          <h3 className="font-medium text-stone-900">Add a judge with a PIN</h3>
          <p className="mb-3 mt-0.5 text-sm text-stone-500">
            You&rsquo;ll see their PIN once, right after you add them.
            {!pageant.eventCode && " Adding a judge turns PIN sign-in on."}
          </p>
          <PinAddJudge action={addPinJudge.bind(null, id)} disabledReason={addJudgeBlocked} />
        </div>
      </Panel>

      <TabletUnlockPanel pageantId={id} code={pageant.tabletUnlockCode} />

      <Panel
        title={`Judges (${judges.length})`}
        description="Choose which divisions and categories each judge scores. Judges see only their own assignment on their tablet."
      >
        {uncovered.length > 0 && (
          <div className="mb-4">
            <Notice tone="amber">
              <p className="font-medium">
                No judge is assigned to score{" "}
                {uncovered.length === 1 ? "this contestant" : `these contestants (${uncovered.length} in all)`}, so
                they won&rsquo;t get a score there:
              </p>
              <ul className="mt-1 list-disc pl-5">
                {uncovered.slice(0, UNCOVERED_SHOWN).map(({ contestant, event }) => (
                  <li key={`${contestant.id}:${event.id}`}>
                    {contestantLabel(contestant) || "Unnamed contestant"} · {event.name}
                  </li>
                ))}
              </ul>
              {uncovered.length > UNCOVERED_SHOWN && (
                <p className="mt-1">and {uncovered.length - UNCOVERED_SHOWN} more.</p>
              )}
              <p className="mt-1">Give a judge that division and category below.</p>
            </Notice>
          </div>
        )}
        {judges.length ? (
          <ul className="divide-y divide-stone-100">
            {judges.map((j, index) => {
              const name = j.name || j.email || `Judge ${index + 1}`;
              const progress = judgeProgress(j, categories, roster, sectionsByJudge.get(j.id));
              const pin = pinInfo.get(j.id);
              return (
                <li key={j.id} className="py-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-stone-800">{name}</p>
                      {pin?.pinOnly ? (
                        <p className="mt-0.5 flex flex-wrap gap-1.5">
                          <Badge tone="plum">PIN sign-in</Badge>
                          {!pin.hasPin && <Badge tone="amber">No PIN yet</Badge>}
                          {pin.locked && <Badge tone="amber">Locked after wrong PINs</Badge>}
                        </p>
                      ) : (
                        j.email && <p className="text-xs text-stone-500">{j.email}</p>
                      )}
                      <p className="mt-1 text-sm text-stone-700">
                        <span className="text-stone-500">Scores: </span>
                        {describeAssignment(j, divisionList, assignable)}
                      </p>
                    </div>
                    <div className="grid justify-items-end gap-1 text-right text-xs text-stone-500">
                      {j.submittedAt ? (
                        <Badge tone="green">
                          Submitted&nbsp;<LocalTime value={j.submittedAt.toISOString()} />
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Not submitted</Badge>
                      )}
                      <p>
                        {progress.total > 0
                          ? `${progress.done} of ${progress.total} scores (${Math.round((progress.done / progress.total) * 100)}%)`
                          : "Nothing to score yet"}
                      </p>
                      <p>
                        {j.lastSyncedAt ? (
                          <>
                            Last synced <LocalTime value={j.lastSyncedAt.toISOString()} />
                          </>
                        ) : (
                          "Hasn't synced any scores yet"
                        )}
                      </p>
                    </div>
                    <RemoveButton
                      action={removeJudge.bind(null, id, j.id)}
                      confirm={`Remove ${name} as a judge? Their scores and feedback will be deleted${
                        pin?.pinOnly ? " and their tablet will be signed out" : ""
                      }. This is recorded in the change log.`}
                    />
                  </div>
                  {pin?.pinOnly && (
                    <div className="mt-2 flex flex-wrap items-start gap-2">
                      {pin.locked && <PinUnlockButton action={unlock} judgeId={j.id} />}
                      <PinReset action={resetJudgePin.bind(null, id, j.id)} name={name} />
                    </div>
                  )}
                  <JudgeAssignmentEditor
                    action={setJudgeAssignment.bind(null, id, j.id)}
                    judge={{
                      name,
                      allDivisions: j.allDivisions,
                      allCategories: j.allCategories,
                      ageGroupIds: j.ageGroupIds,
                      eventIds: j.eventIds,
                      submitted: Boolean(j.submittedAt),
                    }}
                    divisions={divisionList}
                    events={assignable}
                    status={pageant.status}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No judges yet">Add a judge with a PIN above, or create a judge invite link.</EmptyState>
        )}
      </Panel>

      <TabulatorsPanel pageantId={id} />
    </div>
  );
}
