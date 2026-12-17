"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireHeldContestant, requireHolder } from "@/lib/access";
import { WAIVER, consentRows, readSignedName, signingAge, waiverShownError } from "@/lib/consent";
import { FIELD, MAX_HELD, readConsentAnswers, readRelation, relationError } from "@/lib/holder";
import { deletePhoto } from "@/lib/photos";
import {
  isUniqueClash,
  nextContestantNumber,
  readAnswers,
  readDivisionAndBirthday,
  readName,
  readOptionalEvents,
  refresh,
  withNumberRetry,
} from "@/lib/registration-fields";

// Account holders (a parent or guardian, or an adult contestant) registering contestants
// (ROADMAP items 8 and 12). The form helpers are in src/lib/registration-fields.js and src/lib/holder.js.

const CLOSED = { error: "Registration is closed, so entries can no longer be changed." };

// ---------- Registering one contestant ----------

export async function saveRegistration(pageantId, contestantId, _prev, formData) {
  const { user, contestant, pageant } = await requireHeldContestant(pageantId, contestantId);
  if (pageant.status !== "REGISTRATION") return CLOSED;

  const relation = readRelation(formData.get(FIELD.relation));
  if (!relation) return { error: relationError(null) };
  const name = readName(formData);
  if (name.error) return name;
  const division = await readDivisionAndBirthday(pageant, formData, relation === "SELF" ? "self" : "staff");
  if (division.error) return division;
  // Who may sign depends on age today; the division depends on age on the event date.
  const notAllowed = relationError(relation, signingAge(division.dateOfBirth));
  if (notAllowed) return { error: notAllowed };

  if (pageant.requirePhoto && !contestant.photoKey) {
    return { error: "Please upload a photo so the judges can recognize the contestant." };
  }

  const bio = await readAnswers(pageantId, formData, { enforceRequired: true });
  if (bio.error) return bio;
  const events = await readOptionalEvents(pageantId, division.ageGroup, formData);
  if (events.error) return events;

  const consent = readConsentAnswers((k) => formData.get(k), pageant, {
    photoNeeded: Boolean(contestant.photoKey) || pageant.requirePhoto,
  });
  if (consent.error) return consent;
  if (consent.answers[WAIVER]) {
    const changed = waiverShownError((k) => formData.get(k), pageant);
    if (changed) return { error: changed };
  }
  const existing = await db.consent.findMany({ where: { contestantId: contestant.id } });
  const signedName = readSignedName(formData.get(FIELD.signedName));
  const rows = consentRows({
    answers: consent.answers,
    pageant,
    existing,
    // A different person (role) filling in the form gives every answer afresh.
    force: relation !== contestant.holderRelation,
    signedName: signedName ?? "",
    relation,
    recordedBy: { id: user.id, name: user.name },
  });
  // A signature is needed whenever a new answer is recorded; re-saving unchanged answers needs none.
  if (rows.length && !signedName) return { error: "Type your full name to sign the consent section (up to 100 characters)." };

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
            holderRelation: relation,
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
        // The Consent rows are the record of what was agreed; no change-log entry for holder edits.
        if (rows.length) {
          await tx.consent.createMany({ data: rows.map((r) => ({ ...r, contestantId: contestant.id })) });
        }
      }),
    );
  } catch (e) {
    if (!isUniqueClash(e)) throw e;
    return { error: "Lots of people are registering right now. Please submit again." };
  }

  refresh(pageantId);
  redirect(`/compete/${pageantId}/${contestant.id}?saved=1`);
}

// ---------- Adding and removing entries ----------

/** Adds an empty entry (e.g. a sibling) held by this account and opens its form. */
export async function addContestant(pageantId) {
  const { user, pageant } = await requireHolder(pageantId);
  if (pageant.status !== "REGISTRATION") return { error: "Registration is closed, so no one else can be added." };

  const created = await db.$transaction(async (tx) => {
    const held = await tx.contestant.count({ where: { pageantId, userId: user.id } });
    if (held >= MAX_HELD) return null;
    return tx.contestant.create({ data: { pageantId, userId: user.id, displayName: "" }, select: { id: true } });
  });
  if (!created) {
    return { error: `One account can register up to ${MAX_HELD} contestants in a pageant. Contact the director for more.` };
  }
  refresh(pageantId);
  redirect(`/compete/${pageantId}/${created.id}/register`);
}

/** Removes one entry (and its photo) while registration is open. */
export async function withdrawContestant(pageantId, contestantId) {
  const { user, contestant, pageant } = await requireHeldContestant(pageantId, contestantId);
  if (pageant.status !== "REGISTRATION") {
    return { error: "Registration is closed, so entries can't be removed here. Contact the director." };
  }
  // Judges' work only exists if judging already started once; leave those entries to the director.
  const where = { contestantId: contestant.id };
  const [scores, feedback, ticks] = await Promise.all([
    db.score.count({ where }),
    db.feedback.count({ where }),
    db.checklistTick.count({ where }),
  ]);
  if (scores || feedback || ticks) {
    return { error: "The judges have already worked on this contestant, so only the director can remove them." };
  }
  // Answers, events and consent records go with it (cascade).
  const { count } = await db.contestant.deleteMany({ where: { id: contestant.id, pageantId, userId: user.id } });
  if (count) await deletePhoto(contestant.photoKey);
  refresh(pageantId);

  const left = await db.contestant.count({ where: { pageantId, userId: user.id } });
  redirect(left ? `/compete/${pageantId}` : "/dashboard");
}
