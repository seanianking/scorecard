"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { audit, contestantLabel } from "@/lib/audit";
import {
  PAPER,
  PARENT_GUARDIAN,
  RELATIONS,
  RELATION_LABELS,
  WAIVER,
  consentRows,
  consentText,
  readSignedName,
  relationAllowed,
  signingAge,
  waiverShownError,
} from "@/lib/consent";
import { describeConsentRows, readPaperAnswers } from "@/lib/consent-display";

/**
 * The director records consent given on a paper form for one contestant (ROADMAP item 12). Fields:
 * signedName, relation (SELF | PARENT_GUARDIAN) and paperWaiver / paperPhotoJudging / paperPublicity
 * ("yes", "no" or blank). Works at any pageant status: paperwork often arrives late, and consent
 * doesn't affect scores. Records are only ever added.
 */
export async function recordPaperConsent(pageantId, contestantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const contestant =
    typeof contestantId === "string" && contestantId
      ? await db.contestant.findFirst({
          where: { id: contestantId, pageantId },
          select: {
            id: true,
            userId: true,
            displayName: true,
            contestantNumber: true,
            dateOfBirth: true,
            guardianName: true,
            consents: true,
          },
        })
      : null;
  if (!contestant) return { error: "That contestant no longer exists." };

  const signedName = readSignedName(formData.get("signedName"));
  if (!signedName) return { error: "Enter the name signed on the form (at most 100 characters)." };
  const relation = String(formData.get("relation") ?? "");
  if (!RELATIONS.includes(relation)) return { error: "Choose who signed the form." };
  const age = signingAge(contestant.dateOfBirth); // who may sign depends on age today
  if (!relationAllowed(relation, age)) {
    return {
      error:
        age == null
          ? "Without a date of birth we can't tell the contestant is an adult, so a parent or guardian must sign."
          : "The contestant is under 18, so a parent or guardian must sign.",
    };
  }

  const paper = readPaperAnswers((field) => formData.get(field), { hasWaiver: Boolean(consentText(WAIVER, pageant)) });
  if (paper.error) return paper;
  if (!Object.keys(paper.answers).length) return { error: "Choose at least one answer to record." };
  if (paper.answers[WAIVER] !== undefined) {
    const changed = waiverShownError((field) => formData.get(field), pageant);
    if (changed) return { error: changed };
  }

  const rows = consentRows({
    answers: paper.answers,
    pageant,
    existing: contestant.consents,
    signedName,
    relation,
    method: PAPER,
    recordedBy: { id: user.id, name: user.name },
    // Each paper form is its own evidence: one from another signer is recorded even with the same answers.
    matchSigner: true,
  });
  if (!rows.length) return { ok: true, message: "Those answers are already on file, so nothing new was recorded." };

  await db.$transaction(async (tx) => {
    await tx.consent.createMany({ data: rows.map((r) => ({ ...r, contestantId: contestant.id })) });
    // A walk-in's paper form names their guardian; keep it on the contestant if none was recorded.
    if (!contestant.userId && !contestant.guardianName && relation === PARENT_GUARDIAN) {
      await tx.contestant.update({ where: { id: contestant.id }, data: { guardianName: signedName } });
    }
    await audit(tx, pageantId, { id: user.id, name: user.name }, {
      action: "CONSENT_RECORDED",
      contestantId: contestant.id,
      subject: contestantLabel(contestant) || "Unnamed contestant",
      after: `${describeConsentRows(rows)} (paper form, signed by ${signedName}, ${RELATION_LABELS[relation].toLowerCase()})`,
    });
  });

  for (const area of ["manage", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
  return { ok: true, message: `Recorded: ${describeConsentRows(rows)}.` };
}
