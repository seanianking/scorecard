"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireDirector, requireHeldContestant } from "@/lib/access";
import { consentRows, PHOTO_JUDGING, signingAge } from "@/lib/consent";
import { FIELD, readRelation, relationError } from "@/lib/holder";
import { deletePhoto, PhotoError, savePhoto } from "@/lib/photos";

function refresh(pageantId) {
  for (const area of ["manage", "judge", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
}

// `consents` are Consent rows saved in the same transaction as the new photo.
async function replacePhoto(contestant, file, consents = []) {
  let key;
  try {
    key = await savePhoto(file);
  } catch (e) {
    if (e instanceof PhotoError) return { error: e.message };
    console.error("Photo upload failed", e);
    return { error: "The photo couldn't be saved. Please try again." };
  }
  try {
    await db.$transaction(async (tx) => {
      if (consents.length) await tx.consent.createMany({ data: consents.map((r) => ({ ...r, contestantId: contestant.id })) });
      await tx.contestant.update({
        where: { id: contestant.id },
        data: { photoKey: key, photoUpdatedAt: new Date() },
      });
    });
  } catch (e) {
    await deletePhoto(key);
    throw e;
  }
  await deletePhoto(contestant.photoKey);
  refresh(contestant.pageantId);
  return { ok: true, message: "Photo saved." };
}

async function clearPhoto(contestant) {
  await db.contestant.update({ where: { id: contestant.id }, data: { photoKey: null, photoUpdatedAt: new Date() } });
  await deletePhoto(contestant.photoKey);
  refresh(contestant.pageantId);
  return { ok: true, message: "Photo removed." };
}

// ----- Account holder: only while registration is open (same rule as the rest of the entry)

const PHOTO_CLOSED = { error: "Registration is closed, so the photo can't be changed." };

/**
 * Uploading needs consent to the photo being used for judging (ROADMAP item 12). It's recorded with
 * the photo, signed with the account's name, unless the same agreement is already on record.
 */
export async function uploadMyPhoto(pageantId, contestantId, _prev, formData) {
  const { user, contestant, pageant } = await requireHeldContestant(pageantId, contestantId);
  if (pageant.status !== "REGISTRATION") return PHOTO_CLOSED;

  // The relation saved with the entry wins; before the form is first saved, the uploader asks.
  const relation = contestant.holderRelation ?? readRelation(formData.get(FIELD.relation));
  const notAllowed = relationError(relation, signingAge(contestant.dateOfBirth));
  if (notAllowed) return { error: notAllowed };

  const existing = await db.consent.findMany({ where: { contestantId: contestant.id, kind: PHOTO_JUDGING } });
  const rows = consentRows({
    answers: { [PHOTO_JUDGING]: true },
    pageant,
    existing,
    signedName: user.name.trim() || user.email || "Account holder",
    relation,
    recordedBy: { id: user.id, name: user.name },
  });
  if (rows.length && formData.get(FIELD.photoJudging) !== "yes") {
    return { error: "Tick the box to agree to the photo being used for judging, then choose the photo again." };
  }
  return replacePhoto(contestant, formData.get("photo"), rows);
}

export async function removeMyPhoto(pageantId, contestantId) {
  const { contestant, pageant } = await requireHeldContestant(pageantId, contestantId);
  if (pageant.status !== "REGISTRATION") return PHOTO_CLOSED;
  return clearPhoto(contestant);
}

// ----- Director: any time, e.g. taking a photo at check-in

async function directorContestant(pageantId, contestantId) {
  await requireDirector(pageantId);
  return db.contestant.findFirst({ where: { id: contestantId, pageantId } });
}

export async function uploadContestantPhoto(pageantId, contestantId, _prev, formData) {
  const contestant = await directorContestant(pageantId, contestantId);
  if (!contestant) return { error: "That contestant no longer exists." };
  return replacePhoto(contestant, formData.get("photo"));
}

export async function removeContestantPhoto(pageantId, contestantId) {
  const contestant = await directorContestant(pageantId, contestantId);
  if (!contestant) return { error: "That contestant no longer exists." };
  return clearPhoto(contestant);
}
