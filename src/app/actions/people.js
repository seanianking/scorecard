"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { needsGuardian, signingAge } from "@/lib/consent";
import { generateToken, requireAccountUser } from "@/lib/auth";
import { deletePhoto } from "@/lib/photos";
import { requireDirector } from "@/lib/access";
import { INVITE_ROLES } from "@/lib/constants";
import { appliesToDivision, OPTIONAL } from "@/lib/sheet";
import { checkbox, optionalText, parseForm } from "@/lib/validation";
import { describeAssignment } from "@/lib/assignments";
import { audit, auditDuringJudging, contestantLabel, resultsLocked } from "@/lib/audit";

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
  // Judge and tabulator links are always single-use: a forwarded judge link would let anyone score,
  // and a forwarded tabulator link would let anyone see every score.
  const singleUse = data.role === "JUDGE" || data.role === "TABULATOR" ? true : data.singleUse;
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

class RoleConflict extends Error {}

export async function acceptInvite(token, _prev, _formData) {
  const user = await requireAccountUser(`/invite/${encodeURIComponent(token)}`);
  const invite = await db.invite.findUnique({ where: { token }, include: { pageant: true } });
  if (!invite || invite.revokedAt) return { error: "This invite link is no longer valid." };
  if (invite.singleUse && invite.uses > 0) return { error: "This invite link has already been used." };

  const { pageant } = invite;
  if (pageant.directorId === user.id) return { error: "You're the director of this pageant." };

  const key = { pageantId_userId: { pageantId: pageant.id, userId: user.id } };
  // An account can hold several contestants in a pageant (a parent with siblings), so contestants
  // are looked up by account rather than by a unique key.
  const holds = { pageantId: pageant.id, userId: user.id };
  const [existingJudge, existingContestant, existingTabulator] = await Promise.all([
    db.judge.findUnique({ where: key }),
    db.contestant.findFirst({ where: holds }),
    db.tabulator.findUnique({ where: key }),
  ]);

  // One role per person per pageant: a tabulator sees every judge's scores, so they can't also judge
  // or compete, and a judge or contestant can't become a tabulator.
  if (invite.role === "TABULATOR") {
    if (existingTabulator) redirect(`/manage/${pageant.id}/scoring`);
    if (existingJudge) return { error: "You're already a judge in this pageant, so you can't tabulate it." };
    if (existingContestant) return { error: "You're already a contestant in this pageant, so you can't tabulate it." };
  } else if (invite.role === "JUDGE") {
    if (existingJudge) redirect(`/judge/${pageant.id}`);
    if (existingContestant) return { error: "You're already a contestant in this pageant, so you can't judge it." };
    if (existingTabulator) return { error: "You're a tabulator for this pageant, so you can't judge it." };
    if (pageant.status === "COMPLETE") return { error: "This pageant has finished." };
  } else if (invite.role === "CONTESTANT") {
    if (existingContestant) redirect(`/compete/${pageant.id}`);
    if (existingJudge) return { error: "You're already a judge in this pageant, so you can't compete in it." };
    if (existingTabulator) return { error: "You're a tabulator for this pageant, so you can't compete in it." };
    if (pageant.status !== "REGISTRATION") return { error: "Registration for this pageant isn't open." };
  } else {
    return { error: "This invite link is no longer valid." };
  }

  // Claim the invite atomically so a single-use link can't be redeemed twice concurrently.
  let claimed;
  try {
    claimed = await db.$transaction(async (tx) => {
      const { count } = await tx.invite.updateMany({
        where: { id: invite.id, revokedAt: null, ...(invite.singleUse && { uses: 0 }) },
        data: { uses: { increment: 1 } },
      });
      if (!count) return false;
      // Re-check one role per pageant now that this transaction holds the write lock, so two invites
      // for different roles accepted at the same moment can't both succeed.
      const [j, c, t] = await Promise.all([
        tx.judge.findUnique({ where: key, select: { id: true } }),
        tx.contestant.findFirst({ where: holds, select: { id: true } }),
        tx.tabulator.findUnique({ where: key, select: { id: true } }),
      ]);
      if (j || c || t) throw new RoleConflict();
      if (invite.role === "TABULATOR") {
        await tx.tabulator.create({ data: { pageantId: pageant.id, userId: user.id } });
        await audit(tx, pageant.id, { id: user.id, name: user.name }, {
          action: "TABULATOR_ADDED",
          subject: user.name || user.email,
          after: "Can see scoring, results, printouts and exports",
        });
      } else if (invite.role === "JUDGE") {
        await tx.judge.create({ data: { pageantId: pageant.id, userId: user.id } });
      } else {
        // A first, empty entry; the holder fills it in (and can add siblings) on the compete pages.
        const entry = await tx.contestant.create({ data: { pageantId: pageant.id, userId: user.id, displayName: "" } });
        return entry.id;
      }
      return true;
    });
  } catch (e) {
    // Two invites for the same role accepted at once by the same person: the second hits the unique key.
    if (e?.code === "P2002" || e instanceof RoleConflict) return { error: "You've already joined this pageant." };
    throw e;
  }
  if (!claimed) return { error: "This invite link has already been used." };

  revalidatePath("/dashboard");
  refresh(pageant.id);
  if (invite.role === "TABULATOR") redirect(`/manage/${pageant.id}/scoring`);
  redirect(invite.role === "JUDGE" ? `/judge/${pageant.id}` : `/compete/${pageant.id}/${claimed}/register`);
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

/**
 * Fields: contestantNumber, ageGroupId, eventId (repeated, with editEvents=1) and guardianName (with
 * editGuardian=1, walk-ins only). Once results are locked only the guardian name can still change,
 * since it doesn't affect scoring.
 */
export async function updateContestant(pageantId, contestantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  const { data, error } = parseForm(contestantSchema, formData);
  if (error) return { error };

  const contestant = await db.contestant.findFirst({
    where: { id: contestantId, pageantId },
    select: {
      id: true,
      userId: true,
      displayName: true,
      contestantNumber: true,
      ageGroupId: true,
      guardianName: true,
      dateOfBirth: true,
      ageGroup: { select: { name: true } },
      events: { select: { eventId: true, event: { select: { name: true } } } },
    },
  });
  if (!contestant) return { error: "That contestant no longer exists." };

  // Guardian name for a walk-in registered from a paper form (an account holder's own name is theirs).
  const editsGuardian = formData.get("editGuardian") === "1" && !contestant.userId;
  const guardianName = editsGuardian ? String(formData.get("guardianName") ?? "").trim().replace(/\s+/g, " ") : contestant.guardianName;
  if (guardianName.length > 100) return { error: "Parent or guardian name must be at most 100 characters." };
  if (editsGuardian && !guardianName && needsGuardian(signingAge(contestant.dateOfBirth))) {
    return { error: "This contestant is under 18 (or has no date of birth), so they need a parent or guardian name." };
  }

  if (locked) {
    const sameEvents =
      formData.get("editEvents") !== "1" ||
      [...new Set(formData.getAll("eventId"))].sort().join() === contestant.events.map((e) => e.eventId).sort().join();
    const scoringUnchanged =
      (data.ageGroupId || null) === contestant.ageGroupId && data.contestantNumber === contestant.contestantNumber && sameEvents;
    if (!scoringUnchanged) return locked;
    if (guardianName !== contestant.guardianName) {
      await db.contestant.update({ where: { id: contestant.id }, data: { guardianName } });
      refreshAll(pageantId);
    }
    return { ok: true, message: "Saved." };
  }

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
        data: { ageGroupId: ageGroup?.id ?? null, contestantNumber: data.contestantNumber, guardianName },
      });
      if (editsEvents) {
        await tx.contestantEvent.deleteMany({ where: { contestantId: contestant.id } });
        if (eventIds.length) {
          await tx.contestantEvent.createMany({ data: eventIds.map((eventId) => ({ contestantId: contestant.id, eventId })) });
        }
      }
      // Division, number and optional events all change what gets scored and how it's ranked.
      const describe = (number, division, events) =>
        [`#${number ?? "?"}`, division ?? "No division", events === null ? null : `Optional: ${events.join(", ") || "none"}`]
          .filter(Boolean)
          .join(" · ");
      const newEvents = editsEvents
        ? (await tx.event.findMany({ where: { id: { in: eventIds } }, select: { name: true } })).map((e) => e.name)
        : null;
      const before = describe(contestant.contestantNumber, contestant.ageGroup?.name, editsEvents ? contestant.events.map((e) => e.event.name) : null);
      const after = describe(data.contestantNumber, ageGroup?.name, newEvents);
      if (before !== after) {
        await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
          action: "CONTESTANT_CHANGED",
          contestantId: contestant.id,
          subject: contestant.displayName,
          before,
          after,
        });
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
  const { user, pageant } = await requireDirector(pageantId);
  if (resultsLocked(pageant)) return { locked: resultsLocked(pageant) };
  const contestant = await db.contestant.findFirst({ where: { id: contestantId, pageantId } });
  if (contestant) {
    await db.$transaction(async (tx) => {
      const scores = await tx.score.count({ where: { contestantId: contestant.id } });
      await tx.contestant.delete({ where: { id: contestant.id } });
      await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
        action: "CONTESTANT_REMOVED",
        contestantId: contestant.id,
        subject: contestantLabel(contestant),
        before: `${scores} score${scores === 1 ? "" : "s"} entered`,
        after: "Removed, with their scores",
      });
    });
    await deletePhoto(contestant.photoKey);
  }
  refreshAll(pageantId);
  return contestant;
}

/** Removes a contestant and returns to the Contestants & judges tab. */
export async function removeContestant(pageantId, contestantId) {
  const result = await deleteContestant(pageantId, contestantId);
  if (result?.locked) return result.locked;
  redirect(`/manage/${pageantId}/people`);
}

/** Same as removeContestant, but stays where it was called from (the Register tab). */
export async function removeContestantInPlace(pageantId, contestantId) {
  const contestant = await deleteContestant(pageantId, contestantId);
  if (contestant?.locked) return contestant.locked;
  return { ok: true, message: contestant ? `Removed ${contestant.displayName || "the contestant"}.` : "Already removed." };
}

export async function removeJudge(pageantId, judgeId) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  // The judge's scores, comments and ticks are deleted with them, so record that in the change log.
  await db.$transaction(async (tx) => {
    const judge = await tx.judge.findFirst({
      where: { id: judgeId, pageantId },
      select: {
        id: true,
        userId: true,
        user: { select: { name: true, email: true } },
        _count: { select: { scores: true } },
      },
    });
    if (!judge) return;
    await tx.judge.delete({ where: { id: judge.id } });
    // A PIN-only judge's account exists only for this judging spot: sign their tablet out at once and
    // delete the account (if it somehow belongs to anything else, keep it but still sign it out).
    if (judge.user && judge.user.email == null) {
      await tx.session.deleteMany({ where: { userId: judge.userId } });
      const other = await tx.user.findUnique({
        where: { id: judge.userId },
        select: { _count: { select: { judgeIn: true, contestantIn: true, directing: true, tabulating: true } } },
      });
      if (other && Object.values(other._count).every((n) => n === 0)) {
        await tx.user.delete({ where: { id: judge.userId } });
      }
    }
    await audit(tx, pageantId, { id: user.id, name: user.name }, {
      action: "JUDGE_REMOVED",
      judgeId: judge.id,
      subject: judge.user?.name || "Unnamed judge",
      before: `${judge._count.scores} score${judge._count.scores === 1 ? "" : "s"} entered`,
      after: "Removed, with their scores",
    });
  });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Judge assignments (director) ----------

const assignmentSchema = z.object({ allDivisions: checkbox, allCategories: checkbox });
const MAX_ASSIGNMENT_IDS = 200;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

/** Distinct ids from a repeated form field, or null when the list is malformed. */
function readIds(formData, field) {
  const values = formData.getAll(field);
  if (values.length > MAX_ASSIGNMENT_IDS) return null;
  if (values.some((v) => typeof v !== "string" || !ID.test(v))) return null;
  return [...new Set(values)].sort();
}

const sameIds = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Chooses which divisions and categories a judge scores. Fields: allDivisions (checkbox), ageGroupId
 * (repeated), allCategories (checkbox), eventId (repeated). The ids must belong to this pageant.
 * Refused once the pageant is complete, and for a judge who has submitted (reopen them first).
 */
export async function setJudgeAssignment(pageantId, judgeId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  if (pageant.status === "COMPLETE") {
    return { error: "This pageant is complete, so judge assignments can't be changed." };
  }
  const { data, error } = parseForm(assignmentSchema, formData);
  if (error) return { error };
  const ageGroupIds = data.allDivisions ? [] : readIds(formData, "ageGroupId");
  const eventIds = data.allCategories ? [] : readIds(formData, "eventId");
  if (!ageGroupIds || !eventIds) return { error: "Something in the form wasn't valid. Reload the page and try again." };
  if (!data.allDivisions && !ageGroupIds.length) return { error: "Choose at least one division, or tick All divisions." };
  if (!data.allCategories && !eventIds.length) return { error: "Choose at least one category, or tick All categories." };

  const [divisions, events] = await Promise.all([
    db.ageGroup.findMany({ where: { pageantId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
    db.event.findMany({ where: { pageantId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);
  const divisionIds = new Set(divisions.map((d) => d.id));
  const categoryIds = new Set(events.map((e) => e.id));
  if (!ageGroupIds.every((gid) => divisionIds.has(gid)) || !eventIds.every((eid) => categoryIds.has(eid))) {
    return { error: "One of those divisions or categories no longer exists. Reload the page and try again." };
  }

  const after = { allDivisions: data.allDivisions, allCategories: data.allCategories, ageGroupIds, eventIds };
  const result = await db.$transaction(async (tx) => {
    const judge = await tx.judge.findFirst({
      where: { id: judgeId, pageantId },
      include: {
        user: { select: { name: true, email: true } },
        divisions: { select: { ageGroupId: true } },
        categories: { select: { eventId: true } },
      },
    });
    if (!judge) return { error: "That judge is no longer on this pageant." };
    const name = judge.user?.name || judge.user?.email || "This judge";
    if (judge.submittedAt) {
      return {
        error: `${name} has already submitted their scores. Reopen their scores first, then change what they judge.`,
      };
    }
    const before = {
      allDivisions: judge.allDivisions,
      allCategories: judge.allCategories,
      ageGroupIds: judge.divisions.map((d) => d.ageGroupId).sort(),
      eventIds: judge.categories.map((c) => c.eventId).sort(),
    };
    if (
      before.allDivisions === after.allDivisions &&
      before.allCategories === after.allCategories &&
      sameIds(before.ageGroupIds, after.ageGroupIds) &&
      sameIds(before.eventIds, after.eventIds)
    ) {
      return { ok: true, message: "No changes to save." };
    }

    // Only update while the judge is still unsubmitted, so a submission can't slip in between.
    const { count } = await tx.judge.updateMany({
      where: { id: judge.id, pageantId, submittedAt: null },
      data: { allDivisions: after.allDivisions, allCategories: after.allCategories },
    });
    if (!count) {
      return { error: `${name} has just submitted their scores. Reopen their scores first, then change what they judge.` };
    }
    await tx.judgeAgeGroup.deleteMany({ where: { judgeId: judge.id } });
    await tx.judgeEvent.deleteMany({ where: { judgeId: judge.id } });
    if (ageGroupIds.length) {
      await tx.judgeAgeGroup.createMany({ data: ageGroupIds.map((ageGroupId) => ({ judgeId: judge.id, ageGroupId })) });
    }
    if (eventIds.length) {
      await tx.judgeEvent.createMany({ data: eventIds.map((eventId) => ({ judgeId: judge.id, eventId })) });
    }
    await audit(tx, pageantId, { id: user.id, name: user.name }, {
      action: "JUDGE_ASSIGNED",
      judgeId: judge.id,
      subject: name,
      before: describeAssignment(before, divisions, events),
      after: describeAssignment(after, divisions, events),
    });
    return {
      ok: true,
      message:
        pageant.status === "JUDGING"
          ? `Saved. ${name}'s tablet will ask them to refresh their sheet.`
          : "Saved.",
    };
  });

  if (result.ok) {
    refresh(pageantId);
    revalidatePath(`/judge/${pageantId}`, "layout");
  }
  return result;
}
