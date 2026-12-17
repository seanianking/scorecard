// Account holders' entries (ROADMAP items 8 and 12): pure helpers shared by the compete pages, the
// registration form and its server actions. No server-only imports, so client components can use them.

import { fitsAgeGroup, placeInDivision } from "./age.js";
import { PHOTO_JUDGING, PHOTO_PUBLICITY, RELATIONS, SELF, WAIVER, consentText, relationAllowed } from "./consent.js";

/** Most contestants one account can hold in a pageant. */
export const MAX_HELD = 10;

// Form field names, shared by the form and the server so they can't drift apart.
export const FIELD = {
  relation: "holderRelation",
  waiver: "consent_WAIVER",
  photoJudging: "consent_PHOTO_JUDGING",
  photoPublicity: "consent_PHOTO_PUBLICITY",
  signedName: "signedName",
};

/** "draft" (form not submitted yet), "consent" (registered, but a consent is missing or outdated) or "registered". */
export function entryState(contestant, consent) {
  if (!contestant?.registeredAt) return "draft";
  return consent && !consent.complete ? "consent" : "registered";
}

export const ENTRY_STATE_LABELS = {
  draft: "Not registered yet",
  consent: "Consent needed",
  registered: "Registered",
};

/** SELF or PARENT_GUARDIAN, or null for anything else. */
export function readRelation(value) {
  return RELATIONS.includes(value) ? value : null;
}

/** A plain-words error when this relation isn't allowed for a contestant of this age, else null. */
export function relationError(relation, age) {
  if (!relation) return "Choose who's filling this in: the contestant's parent or guardian, or the contestant (18 or older).";
  if (relationAllowed(relation, age)) return null;
  if (relation === SELF && age == null) {
    return "To register yourself as the contestant, enter your date of birth so we can check you're 18 or older. Otherwise choose parent or guardian.";
  }
  return `Contestants under 18 must be registered by a parent or legal guardian. Choose "I'm their parent or legal guardian".`;
}

/**
 * The consent answers on the registration form, from `get(name)` (e.g. formData.get). Returns
 * { answers: { WAIVER?, PHOTO_JUDGING, PHOTO_PUBLICITY } } or { error }. The waiver must be agreed when
 * the pageant has one; photo-for-judging consent must be agreed when a photo is needed (unticked
 * otherwise records a "no"); the publicity question needs a yes or a no.
 */
export function readConsentAnswers(get, pageant, { photoNeeded = false } = {}) {
  const ticked = (name) => get(name) === "yes";
  const answers = {};
  if (consentText(WAIVER, pageant)) {
    if (!ticked(FIELD.waiver)) return { error: "Please read the waiver and tick the box to agree to it." };
    answers[WAIVER] = true;
  }
  const judging = ticked(FIELD.photoJudging);
  if (!judging && photoNeeded) {
    return { error: "Please agree to the photo being used for judging. The judges need it to recognize the contestant." };
  }
  answers[PHOTO_JUDGING] = judging;
  const publicity = get(FIELD.photoPublicity);
  if (publicity !== "yes" && publicity !== "no") {
    return { error: "Please choose Yes or No for sharing the contestant's photo publicly." };
  }
  answers[PHOTO_PUBLICITY] = publicity === "yes";
  return { answers };
}

/**
 * The division the registration form shows as chosen. `picked` is a division the person chose by
 * hand (or saved earlier); it stays while the age fits it. Otherwise the age-based suggestion is used.
 * Returns { chosen, placedByAge, fits, suggested }.
 */
export function chooseDivision(divisions, age, picked) {
  const { fits, suggested } = placeInDivision(divisions, age);
  const hand = picked ? divisions.find((d) => d.id === picked) : null;
  if (hand && (age == null || fitsAgeGroup(hand, age))) return { chosen: hand.id, placedByAge: false, fits, suggested };
  const chosen = age != null && suggested ? suggested : "";
  return { chosen, placedByAge: Boolean(chosen), fits, suggested };
}
