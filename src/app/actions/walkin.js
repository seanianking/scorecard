"use server";

import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { audit } from "@/lib/audit";
import { PAPER, PARENT_GUARDIAN, SELF, consentRows, consentText, needsGuardian, readSignedName, RELATION_LABELS, WAIVER, signingAge, waiverShownError } from "@/lib/consent";
import { describeConsentRows, readPaperAnswers } from "@/lib/consent-display";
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

// ---------- Director registering a walk-in (no account) ----------

/**
 * Fields besides the usual registration ones: guardianName (required under 18 or with no date of
 * birth) and the paper forms collected at the desk (see PAPER_FIELDS in src/lib/consent-display.js).
 */
export async function registerWalkIn(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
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

  // A child (or someone whose age we don't know) is registered by a parent or guardian.
  const rawGuardian = String(formData.get("guardianName") ?? "").trim();
  const guardianName = rawGuardian ? readSignedName(rawGuardian) : "";
  if (guardianName === null) return { error: "Parent or guardian name must be at most 100 characters." };
  const ageToday = signingAge(division.dateOfBirth); // who may sign depends on age today
  if (!guardianName && needsGuardian(ageToday)) {
    return {
      error:
        ageToday == null
          ? "Enter the parent or guardian's name, or a date of birth showing the contestant is 18 or over."
          : "This contestant is under 18, so enter their parent or guardian's name.",
    };
  }

  const paper = readPaperAnswers((field) => formData.get(field), { hasWaiver: Boolean(consentText(WAIVER, pageant)) });
  if (paper.error) return paper;
  if (paper.answers[WAIVER] !== undefined) {
    const changed = waiverShownError((field) => formData.get(field), pageant);
    if (changed) return { error: changed };
  }
  const relation = guardianName ? PARENT_GUARDIAN : SELF;
  const rows = consentRows({
    answers: paper.answers,
    pageant,
    existing: [],
    signedName: guardianName || name.displayName,
    relation,
    method: PAPER,
    recordedBy: { id: user.id, name: user.name },
  });

  let created;
  try {
    created = await withNumberRetry(() =>
      // The contestant, answers, events, consents and change-log entry are saved together or not at all.
      db.$transaction(async (tx) => {
        const contestantNumber = await nextContestantNumber(tx, pageantId);
        const contestant = await tx.contestant.create({
          data: {
            pageantId,
            userId: null,
            displayName: name.displayName,
            guardianName,
            dateOfBirth: division.dateOfBirth,
            ageGroupId: division.ageGroup.id,
            contestantNumber,
            registeredAt: new Date(),
            answers: {
              create: bio.answers.filter((a) => a.value).map((a) => ({ questionId: a.questionId, value: a.value })),
            },
            events: { create: events.eventIds.map((eventId) => ({ eventId })) },
            consents: { create: rows },
          },
          select: { id: true, contestantNumber: true, displayName: true },
        });
        if (rows.length) {
          await audit(tx, pageantId, { id: user.id, name: user.name }, {
            action: "CONSENT_RECORDED",
            contestantId: contestant.id,
            subject: `#${contestant.contestantNumber} ${contestant.displayName}`,
            before: "Nothing on file",
            after: `${describeConsentRows(rows)} (paper form, signed by ${rows[0].signedName}, ${RELATION_LABELS[relation].toLowerCase()})`,
          });
        }
        return contestant;
      }),
    );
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
