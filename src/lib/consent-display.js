// How consents are read from the director's paper-form inputs and shown on the director's pages
// (ROADMAP items 8 and 12). Pure, so the tests can cover it; see src/lib/consent.js for the rules.

import {
  CONSENT_KINDS,
  KIND_LABELS,
  ONLINE,
  PAPER,
  PHOTO_JUDGING,
  PHOTO_PUBLICITY,
  RELATION_LABELS,
  WAIVER,
  consentHash,
  latestConsents,
  normalizeText,
} from "./consent.js";

/** Form field for each kind's paper answer: "yes", "no" or "" (not recorded). */
export const PAPER_FIELDS = {
  [WAIVER]: "paperWaiver",
  [PHOTO_JUDGING]: "paperPhotoJudging",
  [PHOTO_PUBLICITY]: "paperPublicity",
};

export const STATE_LABELS = {
  none: "No waiver",
  missing: "Missing",
  agreed: "Agreed",
  declined: "Declined",
  outdated: "Earlier wording",
};

export const STATE_TONES = { none: "neutral", missing: "amber", agreed: "green", declined: "red", outdated: "amber" };

export const METHOD_LABELS = { [ONLINE]: "Online", [PAPER]: "Paper" };

/**
 * Paper answers from a form. `get(name)` returns the submitted value (FormData#get). Each field may be
 * "yes", "no" or blank; anything else is rejected. Returns { answers } ({ [kind]: true | false }, only
 * kinds answered) or { error }. A waiver answer is refused when the pageant has no waiver.
 */
export function readPaperAnswers(get, { hasWaiver }) {
  const answers = {};
  for (const kind of CONSENT_KINDS) {
    const raw = get(PAPER_FIELDS[kind]);
    const value = raw == null ? "" : String(raw);
    if (value === "") continue;
    if (value !== "yes" && value !== "no") return { error: "Something in the form wasn't valid. Reload the page and try again." };
    if (kind === WAIVER && !hasWaiver) {
      return { error: "This pageant has no waiver now. Reload the page to see the current form." };
    }
    answers[kind] = value === "yes";
  }
  return { answers };
}

/** "Waiver agreed · Photo shared publicly declined", for the change log. */
export function describeConsentRows(rows) {
  return rows.map((r) => `${KIND_LABELS[r.kind]} ${r.granted ? "agreed" : "declined"}`).join(" · ");
}

/** "signed by Jane Doe (Parent or guardian), on paper" */
export function describeSigner({ signedName, relation, method }) {
  const how = method === PAPER ? ", on paper" : "";
  return `signed by ${signedName} (${RELATION_LABELS[relation] ?? relation})${how}`;
}

/** Consent records grouped by contestant id. */
export function consentsByContestant(records) {
  const map = new Map();
  for (const r of records ?? []) {
    if (!map.has(r.contestantId)) map.set(r.contestantId, []);
    map.get(r.contestantId).push(r);
  }
  return map;
}

/**
 * Badges for the director's contestant list, from consentStatus(...): "Consent needed" (not complete),
 * "Waiver outdated", "Photo not public" (publicity not agreed to the current wording). None until the
 * registration is submitted.
 */
export function consentBadges(status, { registered }) {
  if (!registered) return [];
  const badges = [];
  if (!status.complete) badges.push({ label: "Consent needed", tone: "amber" });
  if (status.waiver === "outdated") badges.push({ label: "Waiver outdated", tone: "amber" });
  if (status.photoPublicity !== "agreed") badges.push({ label: "Photo not public", tone: "neutral" });
  return badges;
}

/**
 * How many contestants agreed to a waiver wording other than `newText`, so would be asked again. Only
 * the newest waiver answer of each contestant counts. 0 when the new text is empty (no waiver).
 */
export function countAgreedToOtherWording(records, newText) {
  const text = normalizeText(newText);
  if (!text) return 0;
  const hash = consentHash(text);
  let n = 0;
  for (const list of consentsByContestant(records.filter((r) => r.kind === WAIVER)).values()) {
    const latest = latestConsents(list)[WAIVER];
    if (latest?.granted && latest.textHash !== hash) n += 1;
  }
  return n;
}

/** Change-log before/after for a waiver change: "No waiver", or "Waiver set (1,234 characters)". */
export function describeWaiver(text, { changed = false } = {}) {
  const t = normalizeText(text);
  if (!t) return "No waiver";
  return `${changed ? "Waiver changed" : "Waiver set"} (${t.length.toLocaleString("en-US")} characters)`;
}

/** "Online", "Paper" or "Online and paper", from the newest record of each kind. */
export function methodsUsed(latest) {
  const methods = new Set(Object.values(latest ?? {}).map((r) => r.method));
  if (methods.has(ONLINE) && methods.has(PAPER)) return "Online and paper";
  if (methods.has(PAPER)) return "Paper";
  if (methods.has(ONLINE)) return "Online";
  return "";
}
