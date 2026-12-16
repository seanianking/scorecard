"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireContestant, requireDirector } from "@/lib/access";
import { ageOn, eligibilityDate, fitsAgeGroup, formatAgeRange, formatDate, hasAgeLimits, parseDateInput } from "@/lib/age";
import { appliesToDivision, OPTIONAL } from "@/lib/sheet";

// Registration: contestants registering themselves, and the director registering walk-ins.
//
// Date of birth is only required when the chosen division has age limits (it's needed to check
// eligibility). Divisions without limits take anyone, so the date is optional there.

const MAX_ANSWER = { SHORT_TEXT: 300, LONG_TEXT: 5000 };
const MAX_EVENT_IDS = 100;
const NUMBER_RETRIES = 5;

function refresh(pageantId) {
  for (const area of ["manage", "judge", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
}

const isUniqueClash = (e) => e?.code === "P2002";

function readName(formData) {
  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) return { error: "Name is required." };
  if (displayName.length > 100) return { error: "Name must be at most 100 characters." };
  return { displayName };
}

/**
 * The chosen division (must belong to the pageant) and date of birth (required and checked against
 * the division's ages only when the division has age limits). `who` words the age message.
 */
async function readDivisionAndBirthday(pageant, formData, who) {
  const ageGroupId = String(formData.get("ageGroupId") ?? "");
  const ageGroup = ageGroupId ? await db.ageGroup.findFirst({ where: { id: ageGroupId, pageantId: pageant.id } }) : null;
  if (!ageGroup) return { error: "Choose a division." };

  const raw = String(formData.get("dateOfBirth") ?? "").trim();
  let dateOfBirth = null;
  if (raw) {
    dateOfBirth = parseDateInput(raw);
    if (!dateOfBirth || dateOfBirth > new Date() || dateOfBirth.getUTCFullYear() < 1900) {
      return { error: "Enter a valid date of birth." };
    }
  }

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
  return { ageGroup, dateOfBirth };
}

/** Bio answers for the pageant's questions. Staff may leave required questions blank. */
async function readAnswers(pageantId, formData, { enforceRequired }) {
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
async function readOptionalEvents(pageantId, ageGroup, formData) {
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

async function nextContestantNumber(tx, pageantId) {
  const top = await tx.contestant.aggregate({ where: { pageantId }, _max: { contestantNumber: true } });
  return (top._max.contestantNumber ?? 0) + 1;
}

/** Runs `work` again when a concurrent registration took the same contestant number. */
async function withNumberRetry(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (e) {
      if (!isUniqueClash(e) || attempt >= NUMBER_RETRIES) throw e;
    }
  }
}

// ---------- Contestant registering themselves ----------

export async function saveRegistration(pageantId, _prev, formData) {
  const { contestant, pageant } = await requireContestant(pageantId);
  if (pageant.status !== "REGISTRATION") {
    return { error: "Registration is closed, so your entry can no longer be changed." };
  }

  const name = readName(formData);
  if (name.error) return name;
  const division = await readDivisionAndBirthday(pageant, formData, "self");
  if (division.error) return division;

  if (pageant.requirePhoto && !contestant.photoKey) {
    return { error: "Please upload a photo so the judges can recognize you." };
  }

  const bio = await readAnswers(pageantId, formData, { enforceRequired: true });
  if (bio.error) return bio;
  const events = await readOptionalEvents(pageantId, division.ageGroup, formData);
  if (events.error) return events;

  try {
    await withNumberRetry(() =>
      db.$transaction(async (tx) => {
        const contestantNumber = contestant.contestantNumber ?? (await nextContestantNumber(tx, pageantId));
        await tx.contestant.update({
          where: { id: contestant.id },
          data: {
            displayName: name.displayName,
            dateOfBirth: division.dateOfBirth,
            ageGroupId: division.ageGroup.id,
            contestantNumber,
            registeredAt: contestant.registeredAt ?? new Date(),
          },
        });
        for (const a of bio.answers) {
          if (a.value) {
            await tx.answer.upsert({
              where: { contestantId_questionId: { contestantId: contestant.id, questionId: a.questionId } },
              create: { contestantId: contestant.id, questionId: a.questionId, value: a.value },
              update: { value: a.value },
            });
          } else {
            await tx.answer.deleteMany({ where: { contestantId: contestant.id, questionId: a.questionId } });
          }
        }
        await tx.contestantEvent.deleteMany({ where: { contestantId: contestant.id } });
        if (events.eventIds.length) {
          await tx.contestantEvent.createMany({
            data: events.eventIds.map((eventId) => ({ contestantId: contestant.id, eventId })),
          });
        }
      }),
    );
  } catch (e) {
    if (!isUniqueClash(e)) throw e;
    return { error: "Lots of people are registering right now. Please submit again." };
  }

  refresh(pageantId);
  redirect(`/compete/${pageantId}?saved=1`);
}

// ---------- Director registering a walk-in (no account) ----------

export async function registerWalkIn(pageantId, _prev, formData) {
  const { pageant } = await requireDirector(pageantId);
  if (pageant.status === "COMPLETE") {
    return { error: "This pageant is complete, so no one else can be registered." };
  }

  const name = readName(formData);
  if (name.error) return name;
  const division = await readDivisionAndBirthday(pageant, formData, "staff");
  if (division.error) return division;
  const bio = await readAnswers(pageantId, formData, { enforceRequired: false });
  if (bio.error) return bio;
  const events = await readOptionalEvents(pageantId, division.ageGroup, formData);
  if (events.error) return events;

  let created;
  try {
    created = await withNumberRetry(async () => {
      const contestantNumber = await nextContestantNumber(db, pageantId);
      // One nested create, so the contestant, answers and events are saved together or not at all.
      return db.contestant.create({
        data: {
          pageantId,
          userId: null,
          displayName: name.displayName,
          dateOfBirth: division.dateOfBirth,
          ageGroupId: division.ageGroup.id,
          contestantNumber,
          registeredAt: new Date(),
          answers: {
            create: bio.answers.filter((a) => a.value).map((a) => ({ questionId: a.questionId, value: a.value })),
          },
          events: { create: events.eventIds.map((eventId) => ({ eventId })) },
        },
        select: { id: true, contestantNumber: true, displayName: true },
      });
    });
  } catch (e) {
    if (!isUniqueClash(e)) throw e;
    return { error: "Someone else was being registered at the same moment. Please submit again." };
  }

  refresh(pageantId);
  return {
    ok: true,
    message: `Registered #${created.contestantNumber} ${created.displayName}.`,
    contestantId: created.id,
  };
}
