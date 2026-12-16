"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { generateToken, requireUser } from "@/lib/auth";
import { deletePhoto } from "@/lib/photos";
import { requireDirector } from "@/lib/access";
import { INVITE_ROLES } from "@/lib/constants";
import { appliesToDivision, OPTIONAL } from "@/lib/sheet";
import { checkbox, optionalText, parseForm } from "@/lib/validation";

const refresh = (pageantId) => revalidatePath(`/manage/${pageantId}`, "layout");
// Contestant changes also change judges' sheets and the contestant's own pages.
const refreshAll = (pageantId) => {
  for (const area of ["manage", "judge", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
};

// ---------- Invites (director) ----------

const inviteSchema = z.object({
  role: z.enum(Object.keys(INVITE_ROLES), { error: "Choose a role" }),
  label: optionalText(200),
  singleUse: checkbox,
});

export async function createInvite(pageantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(inviteSchema, formData);
  if (error) return { error };
  // Judge links are always single-use: a forwarded judge link would let anyone score.
  const singleUse = data.role === "JUDGE" ? true : data.singleUse;
  await db.invite.create({
    data: { pageantId, role: data.role, label: data.label, singleUse, token: generateToken(24) },
  });
  refresh(pageantId);
  return { ok: true };
}

export async function revokeInvite(pageantId, inviteId) {
  await requireDirector(pageantId);
  await db.invite.updateMany({
    where: { id: inviteId, pageantId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Accepting an invite (any signed-in user) ----------

export async function acceptInvite(token, _prev, _formData) {
  const user = await requireUser(`/invite/${encodeURIComponent(token)}`);
  const invite = await db.invite.findUnique({ where: { token }, include: { pageant: true } });
  if (!invite || invite.revokedAt) return { error: "This invite link is no longer valid." };
  if (invite.singleUse && invite.uses > 0) return { error: "This invite link has already been used." };

  const { pageant } = invite;
  if (pageant.directorId === user.id) return { error: "You're the director of this pageant." };

  const [existingJudge, existingContestant] = await Promise.all([
    db.judge.findUnique({ where: { pageantId_userId: { pageantId: pageant.id, userId: user.id } } }),
    db.contestant.findUnique({ where: { pageantId_userId: { pageantId: pageant.id, userId: user.id } } }),
  ]);

  if (invite.role === "JUDGE") {
    if (existingJudge) redirect(`/judge/${pageant.id}`);
    if (existingContestant) return { error: "You're already a contestant in this pageant, so you can't judge it." };
    if (pageant.status === "COMPLETE") return { error: "This pageant has finished." };
  } else {
    if (existingContestant) redirect(`/compete/${pageant.id}`);
    if (existingJudge) return { error: "You're already a judge in this pageant, so you can't compete in it." };
    if (pageant.status !== "REGISTRATION") return { error: "Registration for this pageant isn't open." };
  }

  // Claim the invite atomically so a single-use link can't be redeemed twice concurrently.
  const claimed = await db.$transaction(async (tx) => {
    const { count } = await tx.invite.updateMany({
      where: { id: invite.id, revokedAt: null, ...(invite.singleUse && { uses: 0 }) },
      data: { uses: { increment: 1 } },
    });
    if (!count) return false;
    if (invite.role === "JUDGE") {
      await tx.judge.create({ data: { pageantId: pageant.id, userId: user.id } });
    } else {
      await tx.contestant.create({ data: { pageantId: pageant.id, userId: user.id, displayName: user.name } });
    }
    return true;
  });
  if (!claimed) return { error: "This invite link has already been used." };

  revalidatePath("/dashboard");
  refresh(pageant.id);
  redirect(invite.role === "JUDGE" ? `/judge/${pageant.id}` : `/compete/${pageant.id}/register`);
}

// ---------- Managing people (director) ----------

const contestantSchema = z.object({
  ageGroupId: z.string().max(100).optional().default(""),
  contestantNumber: z
    .string()
    .optional()
    .default("")
    .transform((v, ctx) => {
      if (!v.trim()) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 9999) {
        ctx.addIssue({ code: "custom", message: "Contestant number must be a whole number from 1 to 9999" });
        return z.NEVER;
      }
      return n;
    }),
});

const MAX_EVENT_IDS = 100;

/**
 * Optional events ticked on the contestant form: each must be an optional event of this pageant that
 * is offered in the contestant's division (or in every division, when they have none).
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
    if (!appliesToDivision(shaped, ageGroup?.id ?? null)) {
      return {
        error: ageGroup
          ? `${e.name} isn't offered in ${ageGroup.name}. Untick it or choose another division.`
          : `${e.name} is only offered in some divisions. Choose a division first.`,
      };
    }
  }
  return { eventIds: ids };
}

export async function updateContestant(pageantId, contestantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(contestantSchema, formData);
  if (error) return { error };

  const contestant = await db.contestant.findFirst({ where: { id: contestantId, pageantId }, select: { id: true } });
  if (!contestant) return { error: "That contestant no longer exists." };

  let ageGroup = null;
  if (data.ageGroupId) {
    ageGroup = await db.ageGroup.findFirst({ where: { id: data.ageGroupId, pageantId } });
    if (!ageGroup) return { error: "Choose a valid division." };
  }
  if (data.contestantNumber !== null) {
    const clash = await db.contestant.findFirst({
      where: { pageantId, contestantNumber: data.contestantNumber, NOT: { id: contestantId } },
    });
    if (clash) return { error: `Number ${data.contestantNumber} is already assigned to ${clash.displayName || "another contestant"}.` };
  }

  // The optional events are only replaced when the form included them (see ContestantAdminForm).
  const editsEvents = formData.get("editEvents") === "1";
  let eventIds = [];
  if (editsEvents) {
    const events = await readOptionalEvents(pageantId, ageGroup, formData);
    if (events.error) return events;
    eventIds = events.eventIds;
  }

  try {
    await db.$transaction(async (tx) => {
      await tx.contestant.update({
        where: { id: contestant.id },
        data: { ageGroupId: ageGroup?.id ?? null, contestantNumber: data.contestantNumber },
      });
      if (editsEvents) {
        await tx.contestantEvent.deleteMany({ where: { contestantId: contestant.id } });
        if (eventIds.length) {
          await tx.contestantEvent.createMany({ data: eventIds.map((eventId) => ({ contestantId: contestant.id, eventId })) });
        }
      }
    });
  } catch (e) {
    if (e?.code === "P2002") return { error: `Number ${data.contestantNumber} was just given to someone else. Choose another.` };
    if (e?.code === "P2025") return { error: "That contestant no longer exists." };
    throw e;
  }
  refreshAll(pageantId);
  return { ok: true, message: "Saved." };
}

async function deleteContestant(pageantId, contestantId) {
  await requireDirector(pageantId);
  const contestant = await db.contestant.findFirst({ where: { id: contestantId, pageantId } });
  if (contestant) {
    await db.contestant.delete({ where: { id: contestant.id } });
    await deletePhoto(contestant.photoKey);
  }
  refreshAll(pageantId);
  return contestant;
}

/** Removes a contestant and returns to the Contestants & judges tab. */
export async function removeContestant(pageantId, contestantId) {
  await deleteContestant(pageantId, contestantId);
  redirect(`/manage/${pageantId}/people`);
}

/** Same as removeContestant, but stays where it was called from (the Register tab). */
export async function removeContestantInPlace(pageantId, contestantId) {
  const contestant = await deleteContestant(pageantId, contestantId);
  return { ok: true, message: contestant ? `Removed ${contestant.displayName || "the contestant"}.` : "Already removed." };
}

export async function removeJudge(pageantId, judgeId) {
  await requireDirector(pageantId);
  await db.judge.deleteMany({ where: { id: judgeId, pageantId } });
  refresh(pageantId);
  return { ok: true };
}
