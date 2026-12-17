// Parents as account holders, waivers and photo consent (ROADMAP items 8 and 12). Pure helpers,
// shared by the registration forms, the server actions, the director's pages and the tests.
//
// Consents are recorded per contestant as an append-only list (the Consent model): the newest record of
// a kind is the current answer. Each record keeps the exact wording it was given for, so changing the
// waiver later never changes what someone agreed to; an answer given to an older wording counts as
// "outdated" and is asked for again at the next save.
//
// General guidance, not legal advice: US law on children's data (COPPA, under 13) and state waiver
// rules vary. The wording below is a starting point for a lawyer to review before launch.

import { sha256, toHex } from "./sha256.js";

export const WAIVER = "WAIVER";
export const PHOTO_JUDGING = "PHOTO_JUDGING";
export const PHOTO_PUBLICITY = "PHOTO_PUBLICITY";
export const CONSENT_KINDS = [WAIVER, PHOTO_JUDGING, PHOTO_PUBLICITY];

export const SELF = "SELF";
export const PARENT_GUARDIAN = "PARENT_GUARDIAN";
export const RELATIONS = [SELF, PARENT_GUARDIAN];

export const ONLINE = "ONLINE";
export const PAPER = "PAPER";

/** Contestants younger than this need a parent or guardian as the account holder. */
export const ADULT_AGE = 18;
/** Under this age, US COPPA rules may apply (see the ROADMAP's "Children's data"). */
export const COPPA_AGE = 13;

export const MAX_WAIVER_LENGTH = 20_000;
export const MAX_SIGNED_NAME = 100;

export const PHOTO_JUDGING_TEXT =
  "I agree that the photo uploaded for this contestant may be stored by this pageant and shown to its director and judges, only to recognize the contestant during judging and to prepare results. It isn't shown publicly. I can remove the photo while registration is open, or ask the director to delete it at any time.";

export const PHOTO_PUBLICITY_TEXT =
  "I also agree that the pageant may share this contestant's photo, name and placings publicly, for example in results announcements and on social media.";

export const KIND_LABELS = {
  [WAIVER]: "Waiver",
  [PHOTO_JUDGING]: "Photo for judging",
  [PHOTO_PUBLICITY]: "Photo shared publicly",
};

export const RELATION_LABELS = {
  [SELF]: "The contestant",
  [PARENT_GUARDIAN]: "Parent or guardian",
};

/** sha256 hex of the wording, after normalizing line endings and outer whitespace. */
export function consentHash(text) {
  return toHex(sha256(normalizeText(text)));
}

export function normalizeText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

/** The wording a consent of this kind is given for in this pageant ("" = not asked). */
export function consentText(kind, pageant) {
  if (kind === WAIVER) return normalizeText(pageant?.waiverText);
  if (kind === PHOTO_JUDGING) return PHOTO_JUDGING_TEXT;
  if (kind === PHOTO_PUBLICITY) return PHOTO_PUBLICITY_TEXT;
  return "";
}

/** Newest record of each kind, from a list in any order: { WAIVER?: record, ... }. */
export function latestConsents(records) {
  const latest = {};
  for (const r of records ?? []) {
    const current = latest[r.kind];
    const t = new Date(r.createdAt).getTime();
    if (!current || t > new Date(current.createdAt).getTime() || (t === new Date(current.createdAt).getTime() && r.id > current.id)) {
      latest[r.kind] = r;
    }
  }
  return latest;
}

/**
 * Where a contestant stands on each consent:
 *   waiver:         "none" (pageant has no waiver) | "missing" | "agreed" | "outdated" | "declined"
 *   photoJudging:   "missing" | "agreed" | "declined" | "outdated"
 *   photoPublicity: "missing" | "agreed" | "declined" | "outdated"
 * plus `complete`: true when everything registration needs is in place (waiver agreed to the current
 * wording when there is one; judging-photo consent agreed when there's a photo or the pageant
 * requires one; a publicity answer, yes or no, given).
 */
export function consentStatus(records, pageant, { hasPhoto = false } = {}) {
  const latest = latestConsents(records);
  const state = (kind) => {
    const text = consentText(kind, pageant);
    if (kind === WAIVER && !text) return "none";
    const r = latest[kind];
    if (!r) return "missing";
    if (r.textHash !== consentHash(text)) return "outdated";
    return r.granted ? "agreed" : "declined";
  };
  const waiver = state(WAIVER);
  const photoJudging = state(PHOTO_JUDGING);
  const photoPublicity = state(PHOTO_PUBLICITY);
  const photoNeeded = hasPhoto || Boolean(pageant?.requirePhoto);
  const complete =
    (waiver === "none" || waiver === "agreed") &&
    (!photoNeeded || photoJudging === "agreed") &&
    (photoPublicity === "agreed" || photoPublicity === "declined");
  return { waiver, photoJudging, photoPublicity, complete, latest };
}

/**
 * True when the account holder has to be the contestant's parent or guardian: the contestant is
 * under ADULT_AGE, or their age isn't known.
 */
export function needsGuardian(age) {
  return age == null || age < ADULT_AGE;
}

/** The relation is allowed for a contestant of this age (SELF only for adults). */
export function relationAllowed(relation, age) {
  if (relation === PARENT_GUARDIAN) return true;
  if (relation === SELF) return age != null && age >= ADULT_AGE;
  return false;
}

/** Trimmed signature, or null if it's empty or too long. */
export function readSignedName(value) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name || name.length > MAX_SIGNED_NAME) return null;
  return name;
}

/**
 * The Consent rows to create for one submission. `answers` is { [kind]: true | false | undefined }
 * (undefined = not asked on this form, nothing recorded).
 *
 * An answer is "unchanged", and not recorded again, when the newest record of its kind (from any
 * relation or method) has the same choice for the same wording. The registration form and the photo
 * uploader use this same rule to decide whether to ask, so they never disagree with the server.
 *   force:       record every answer (e.g. the person filling in the form changed role)
 *   matchSigner: a paper form from a different signer, relation or method is a new record too
 */
export function consentRows({ answers, pageant, existing, signedName, relation, method = ONLINE, recordedBy, force = false, matchSigner = false }) {
  const latest = latestConsents(existing);
  const rows = [];
  for (const kind of CONSENT_KINDS) {
    const granted = answers?.[kind];
    if (granted !== true && granted !== false) continue;
    const text = consentText(kind, pageant);
    if (!text) continue;
    const textHash = consentHash(text);
    const current = latest[kind];
    const same =
      current &&
      current.granted === granted &&
      current.textHash === textHash &&
      (!matchSigner || (current.signedName === signedName && current.relation === relation && current.method === method));
    if (same && !force) continue;
    rows.push({
      kind,
      granted,
      text,
      textHash,
      signedName,
      relation,
      method,
      recordedById: recordedBy?.id ?? null,
      recordedByName: recordedBy?.name ?? "",
    });
  }
  return rows;
}

/** Form field carrying the hash of the waiver wording the form showed. */
export const WAIVER_HASH_FIELD = "waiverHash";

/**
 * Agreeing to the waiver is only valid for the wording that was on screen: if the director changed it
 * after the form loaded, the posted hash won't match and the person must reload and read it again.
 * Returns an error message or null. `get` reads a form field.
 */
export function waiverShownError(get, pageant) {
  const text = consentText(WAIVER, pageant);
  if (!text) return null;
  if (get(WAIVER_HASH_FIELD) === consentHash(text)) return null;
  return "The waiver was changed while this page was open. Reload the page, read the new wording and agree again.";
}

/** The age that decides who may sign: on today's date (not the event date). */
export function signingAge(dateOfBirth, today = new Date()) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const on = new Date(today);
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  if (on.getUTCMonth() < dob.getUTCMonth() || (on.getUTCMonth() === dob.getUTCMonth() && on.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}
