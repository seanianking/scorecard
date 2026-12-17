// The change log (ROADMAP item 4): who changed what, when and why.
//
// Entries are only ever added. Write them in the same transaction as the change they describe, by
// passing the transaction client as `tx`. Keep this module free of server-only imports so the labels
// can be used in client components too.

export const AUDIT = {
  SCORE_SET: "Score entered",
  SCORE_CHANGED: "Score changed",
  SCORE_CLEARED: "Score cleared",
  COMMENT_CHANGED: "Comment changed",
  CHECKLIST_CHANGED: "Checklist changed",
  JUDGE_SUBMITTED: "Judge submitted scores",
  JUDGE_REOPENED: "Judge's scores reopened",
  JUDGE_ASSIGNED: "Judge assignment changed",
  STATUS_CHANGED: "Pageant status changed",
  CLOSED_WITHOUT_ALL_SUBMITTED: "Judging closed before every judge submitted",
  RESULTS_SIGNED_OFF: "Results signed off",
  RESULTS_PUBLISHED: "Results published",
  RESULTS_UNPUBLISHED: "Results unpublished",
  SETUP_CHANGED: "Scoring setup changed",
  CONTESTANT_CHANGED: "Contestant changed",
  CONTESTANT_REMOVED: "Contestant removed",
  JUDGE_REMOVED: "Judge removed",
  RESULTS_EXPORTED: "Results exported",
  PIN_SIGNIN_CHANGED: "Judge PIN sign-in changed",
  JUDGE_PIN_SET: "Judge PIN set",
  JUDGE_ADDED: "Judge added",
  PIN_LOCKOUT: "PIN sign-in locked after failed attempts",
  PIN_LOCKOUT_CLEARED: "PIN sign-in lock lifted",
  TABULATOR_ADDED: "Tabulator added",
  TABULATOR_REMOVED: "Tabulator removed",
  SCORES_IMPORTED: "Scores imported from a tablet",
  TABLET_UNLOCK_CODE_CHANGED: "Tablet unlock code changed",
  CONSENT_RECORDED: "Consent recorded",
  WAIVER_CHANGED: "Waiver changed",
};

/**
 * Once judging is complete, nothing that affects results may change until the director moves the
 * pageant back to Judging (which clears the sign-off and unpublishes). Returns an action error or null.
 */
export function resultsLocked(pageant) {
  return pageant.status === "COMPLETE"
    ? {
        error:
          "Judging is complete, so results are locked. To change this, move the pageant back to Judging on the Overview tab first (that clears the sign-off and hides published results).",
      }
    : null;
}

/** While judging is open, changes that affect scoring go in the change log. */
export function auditDuringJudging(tx, pageant, actor, entry) {
  return pageant.status === "JUDGING" ? audit(tx, pageant.id, actor, entry) : null;
}

export const AUDIT_REASON_MAX = 500;
const TEXT_MAX = 2000;

const clip = (value) => {
  const text = value == null ? "" : String(value);
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text;
};

/**
 * Adds one entry. `actor` is the signed-in user ({ id, name }) or null for the system.
 * Other fields: action (a key of AUDIT), judgeId, contestantId, eventId, subject, before, after, reason.
 */
export function audit(tx, pageantId, actor, entry) {
  if (!Object.hasOwn(AUDIT, entry.action)) throw new Error(`Unknown audit action: ${entry.action}`);
  return tx.auditEntry.create({
    data: {
      pageantId,
      actorId: actor?.id ?? null,
      actorName: clip(actor?.name ?? "System"),
      action: entry.action,
      judgeId: entry.judgeId ?? null,
      contestantId: entry.contestantId ?? null,
      eventId: entry.eventId ?? null,
      subject: clip(entry.subject),
      before: clip(entry.before),
      after: clip(entry.after),
      reason: clip(entry.reason),
    },
  });
}

/** "#12 Ava Martinez" */
export function contestantLabel(contestant) {
  const name = contestant.displayName ?? contestant.name ?? "";
  const number = contestant.contestantNumber ?? contestant.number;
  return number != null ? `#${number} ${name}`.trim() : name;
}
