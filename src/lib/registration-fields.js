import "server-only";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ageOn, eligibilityDate, fitsAgeGroup, formatAgeRange, formatDate, hasAgeLimits, parseDateInput, placeInDivision } from "@/lib/age";
import { appliesToDivision, OPTIONAL } from "@/lib/sheet";

// Reading and checking the registration form, shared by account holders registering contestants
// (src/app/actions/registration.js) and the director registering walk-ins (src/app/actions/walkin.js).
//
// Date of birth is only required when the chosen division has age limits (it's needed to check
// eligibility). Divisions without limits take anyone, so the date is optional there. With a date of
// birth and no division chosen, the contestant is placed automatically when only one division fits.

const MAX_ANSWER = { SHORT_TEXT: 300, LONG_TEXT: 5000 };
const MAX_EVENT_IDS = 100;
const NUMBER_RETRIES = 5;

export function refresh(pageantId) {
  for (const area of ["manage", "judge", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
  revalidatePath("/dashboard");
}

export const isUniqueClash = (e) => e?.code === "P2002";

export function readName(formData) {
  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) return { error: "Name is required." };
  if (displayName.length > 100) return { error: "Name must be at most 100 characters." };
  return { displayName };
}

/**
 * The chosen division (must belong to the pageant) and date of birth (required and checked against
 * the division's ages only when the division has age limits). `who` words the age message.
 */
export async function readDivisionAndBirthday(pageant, formData, who) {
  const raw = String(formData.get("dateOfBirth") ?? "").trim();
  let dateOfBirth = null;
  if (raw) {
    dateOfBirth = parseDateInput(raw);
    if (!dateOfBirth || dateOfBirth > new Date() || dateOfBirth.getUTCFullYear() < 1900) {
      return { error: "Enter a valid date of birth." };
    }
  }
  const age = dateOfBirth ? ageOn(dateOfBirth, eligibilityDate(pageant)) : null;

  // Automatic placement (ROADMAP item 12): with no division chosen, use the one the age points to.
  let ageGroupId = String(formData.get("ageGroupId") ?? "");
  if (!ageGroupId && age != null) {
    const divisions = await db.ageGroup.findMany({ where: { pageantId: pageant.id } });
    ageGroupId = placeInDivision(divisions, age).suggested ?? "";
    if (!ageGroupId) {
      return {
        error: placeInDivision(divisions, age).fits.length
          ? "More than one division fits this age. Choose one."
          : `No division fits age ${age} on ${formatDate(eligibilityDate(pageant))}.`,
      };
    }
  }
  const ageGroup = ageGroupId ? await db.ageGroup.findFirst({ where: { id: ageGroupId, pageantId: pageant.id } }) : null;
  if (!ageGroup) return { error: "Choose a division." };

  if (hasAgeLimits(ageGroup)) {
    const range = formatAgeRange(ageGroup);
    if (!dateOfBirth) {
      return { error: `${ageGroup.name} has age limits (${range}), so a date of birth is needed.` };
    }
    const asOf = eligibilityDate(pageant);
    const age = ageOn(dateOfBirth, asOf);
    if (!fitsAgeGroup(ageGroup, age)) {
      const subject = who === "self" ? "You'll" : "They'll";
      return { error: `${subject} be ${age} on ${formatDate(asOf)}, which is outside ${ageGroup.name} (${range}).` };
    }
  }
  return { ageGroup, dateOfBirth, age };
}

/** Bio answers for the pageant's questions. Staff may leave required questions blank. */
export async function readAnswers(pageantId, formData, { enforceRequired }) {
  const questions = await db.question.findMany({ where: { pageantId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const answers = [];
  for (const q of questions) {
    const value = String(formData.get(`q_${q.id}`) ?? "").trim();
    if (enforceRequired && q.required && !value) return { error: `Please answer: “${q.prompt}”` };
    const max = MAX_ANSWER[q.type] ?? 300;
    if (value.length > max) return { error: `The answer to “${q.prompt}” must be at most ${max} characters.` };
    answers.push({ questionId: q.id, value });
  }
  return { answers };
}

/**
 * The optional events ticked on the form. Every one must be an optional event of this pageant that is
 * offered in the chosen division.
 */
export async function readOptionalEvents(pageantId, ageGroup, formData) {
  const ids = [...new Set(formData.getAll("eventId").filter((v) => typeof v === "string" && v))];
  if (!ids.length) return { eventIds: [] };
  if (ids.length > MAX_EVENT_IDS) return { error: "Too many events were chosen." };
  const events = await db.event.findMany({
    where: { id: { in: ids }, pageantId, kind: OPTIONAL },
    select: { id: true, name: true, allAgeGroups: true, ageGroups: { select: { ageGroupId: true } } },
  });
  if (events.length !== ids.length) {
    return { error: "One of the additional events is no longer offered. Reload the page and try again." };
  }
  for (const e of events) {
    const shaped = { allAgeGroups: e.allAgeGroups, ageGroupIds: e.ageGroups.map((l) => l.ageGroupId) };
    if (!appliesToDivision(shaped, ageGroup.id)) {
      return { error: `${e.name} isn't offered in ${ageGroup.name}. Untick it or choose another division.` };
    }
  }
  return { eventIds: ids };
}

export async function nextContestantNumber(tx, pageantId) {
  const top = await tx.contestant.aggregate({ where: { pageantId }, _max: { contestantNumber: true } });
  return (top._max.contestantNumber ?? 0) + 1;
}

/** Runs `work` again when a concurrent registration took the same contestant number. */
export async function withNumberRetry(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (e) {
      if (!isUniqueClash(e) || attempt >= NUMBER_RETRIES) throw e;
    }
  }
}
