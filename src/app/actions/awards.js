"use server";

// Director-only tabulation setup (ROADMAP item 3): dropping each score's highest and lowest, the
// tie-break order, and the awards announced at the end (High Point, Best Talent, ...).
// Every id is checked against the pageant. Changes are refused once results are locked and go in
// the change log while judging is open.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { auditDuringJudging, resultsLocked } from "@/lib/audit";
import { AWARD_KINDS, AWARD_PLACES_MAX, CATEGORY, parseTieBreaks } from "@/lib/tabulation";
import { checkbox, intField, parseForm, text } from "@/lib/validation";
import { describeAward, describeDropHighLow, describeTieBreaks } from "@/components/manage/AwardSummary";

const TIE_BREAK_MAX = 10;
const ID_LIST_MAX = 200;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

const notFoundError = { error: "That award no longer exists. Refresh the page." };
const badFormError = { error: "Something in the form wasn't valid. Reload the page and try again." };
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const actorOf = (user) => ({ id: user.id, name: user.name });

// Awards and settings show up on the director's pages and, once published, to contestants.
function refresh(pageantId) {
  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/compete/${pageantId}`, "layout");
}

/** Repeated form field -> ids in the order given, without duplicates. null when malformed. */
function readIds(formData, field) {
  const values = formData.getAll(field);
  if (values.length > ID_LIST_MAX) return null;
  if (values.some((v) => typeof v !== "string" || !ID.test(v))) return null;
  return [...new Set(values)];
}

const lookups = (tx, pageantId) =>
  Promise.all([
    tx.event.findMany({ where: { pageantId }, select: { id: true, name: true, kind: true } }),
    tx.ageGroup.findMany({ where: { pageantId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]).then(([events, divisions]) => ({ events, divisions }));

// ---------- How results are worked out ----------

const settingsSchema = z.object({ dropHighLow: checkbox });

/** Fields: dropHighLow (checkbox), tieBreakEventId (repeated, in order). */
export async function updateTabulationSettings(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const { data, error } = parseForm(settingsSchema, formData);
  if (error) return { error };
  const tieBreakIds = readIds(formData, "tieBreakEventId");
  if (!tieBreakIds) return badFormError;
  if (tieBreakIds.length > TIE_BREAK_MAX) return { error: `Choose at most ${TIE_BREAK_MAX} tie-breaks.` };

  const result = await db.$transaction(async (tx) => {
    const { events } = await lookups(tx, pageantId);
    const known = new Set(events.map((e) => e.id));
    if (!tieBreakIds.every((eid) => known.has(eid))) {
      return { error: "One of those categories no longer exists. Reload the page and try again." };
    }
    const current = await tx.pageant.findUnique({
      where: { id: pageantId },
      select: { dropHighLow: true, tieBreakEventIds: true },
    });
    const beforeIds = parseTieBreaks(current.tieBreakEventIds).filter((eid) => known.has(eid));
    const dropChanged = current.dropHighLow !== data.dropHighLow;
    const tieBreaksChanged = beforeIds.join(",") !== tieBreakIds.join(",");
    if (!dropChanged && !tieBreaksChanged) return { ok: true, message: "No changes to save." };

    await tx.pageant.update({
      where: { id: pageantId },
      data: { dropHighLow: data.dropHighLow, tieBreakEventIds: JSON.stringify(tieBreakIds) },
    });
    const subject = "How results are worked out";
    if (dropChanged) {
      await auditDuringJudging(tx, pageant, actorOf(user), {
        action: "SETUP_CHANGED",
        subject,
        before: describeDropHighLow(current.dropHighLow),
        after: describeDropHighLow(data.dropHighLow),
      });
    }
    if (tieBreaksChanged) {
      await auditDuringJudging(tx, pageant, actorOf(user), {
        action: "SETUP_CHANGED",
        subject,
        before: describeTieBreaks(beforeIds, events),
        after: describeTieBreaks(tieBreakIds, events),
      });
    }
    return { ok: true, message: "Saved." };
  });
  if (result.error) return result;
  refresh(pageantId);
  return result;
}

// ---------- Awards ----------

const awardSchema = z.object({
  name: text("Award name", 80),
  kind: z.enum(AWARD_KINDS, { error: "Choose what the award is for" }),
  eventId: z.string().max(100).optional().default(""),
  allAgeGroups: checkbox,
  places: intField("Places", 1, AWARD_PLACES_MAX),
  exclusive: checkbox,
});

/**
 * Validates the award form against the pageant. Returns { award, description, lookups } or { error }.
 * Runs inside the transaction so the categories and divisions can't vanish before the write.
 */
async function readAward(tx, pageantId, formData, exceptId) {
  const { data, error } = parseForm(awardSchema, formData);
  if (error) return { error };
  const ageGroupIds = data.allAgeGroups ? [] : readIds(formData, "ageGroupId");
  if (!ageGroupIds) return badFormError;
  if (!data.allAgeGroups && !ageGroupIds.length) return { error: "Choose at least one division, or tick All divisions." };

  const found = await lookups(tx, pageantId);
  let eventId = null;
  if (data.kind === CATEGORY) {
    if (!data.eventId) return { error: "Choose the category this award is for." };
    if (!found.events.some((e) => e.id === data.eventId)) {
      return { error: "That category no longer exists. Reload the page and try again." };
    }
    eventId = data.eventId;
  }
  const divisionIds = new Set(found.divisions.map((d) => d.id));
  if (!ageGroupIds.every((gid) => divisionIds.has(gid))) {
    return { error: "One of those divisions no longer exists. Reload the page and try again." };
  }

  const others = await tx.award.findMany({ where: { pageantId }, select: { id: true, name: true } });
  if (others.some((a) => a.id !== exceptId && sameName(a.name, data.name))) {
    return { error: `There's already an award named “${data.name}”.` };
  }

  const award = {
    name: data.name,
    kind: data.kind,
    eventId,
    allAgeGroups: data.allAgeGroups,
    ageGroupIds,
    places: data.places,
    exclusive: data.exclusive,
  };
  return { award, lookups: found };
}

const awardData = ({ ageGroupIds: _ids, ...award }) => award;

/** Fields: name, kind, eventId (CATEGORY only), allAgeGroups, ageGroupId (repeated), places, exclusive. */
export async function addAward(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;

  const result = await db.$transaction(async (tx) => {
    const read = await readAward(tx, pageantId, formData);
    if (read.error) return read;
    const { award } = read;
    const last = await tx.award.findFirst({ where: { pageantId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    await tx.award.create({
      data: {
        ...awardData(award),
        pageantId,
        sortOrder: (last?.sortOrder ?? -1) + 1,
        ageGroups: { create: award.ageGroupIds.map((ageGroupId) => ({ ageGroupId })) },
      },
    });
    await auditDuringJudging(tx, pageant, actorOf(user), {
      action: "SETUP_CHANGED",
      eventId: award.eventId,
      subject: `New award: ${award.name}`,
      after: describeAward(award, read.lookups),
    });
    return { ok: true, message: `Added ${award.name}.` };
  });
  if (result.error) return result;
  refresh(pageantId);
  return result;
}

export async function updateAward(pageantId, awardId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  if (typeof awardId !== "string") return notFoundError;

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.award.findFirst({
      where: { id: awardId, pageantId },
      include: { ageGroups: { select: { ageGroupId: true } } },
    });
    if (!existing) return notFoundError;
    const read = await readAward(tx, pageantId, formData, existing.id);
    if (read.error) return read;
    const { award } = read;

    const before = describeAward({ ...existing, ageGroupIds: existing.ageGroups.map((g) => g.ageGroupId) }, read.lookups);
    const after = describeAward(award, read.lookups);
    if (before === after && existing.name === award.name) return { ok: true, message: "No changes to save." };

    await tx.award.update({ where: { id: existing.id }, data: awardData(award) });
    await tx.awardAgeGroup.deleteMany({ where: { awardId: existing.id } });
    if (award.ageGroupIds.length) {
      await tx.awardAgeGroup.createMany({ data: award.ageGroupIds.map((ageGroupId) => ({ awardId: existing.id, ageGroupId })) });
    }
    await auditDuringJudging(tx, pageant, actorOf(user), {
      action: "SETUP_CHANGED",
      eventId: award.eventId,
      subject: existing.name === award.name ? `Award: ${award.name}` : `Award: ${existing.name} (renamed ${award.name})`,
      before,
      after,
    });
    return { ok: true, message: "Saved." };
  });
  if (result.error) return result;
  refresh(pageantId);
  return result;
}

export async function deleteAward(pageantId, awardId, _prev, _formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  if (typeof awardId !== "string") return notFoundError;

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.award.findFirst({
      where: { id: awardId, pageantId },
      include: { ageGroups: { select: { ageGroupId: true } } },
    });
    if (!existing) return notFoundError;
    const found = await lookups(tx, pageantId);
    // Division links cascade with the award.
    await tx.award.delete({ where: { id: existing.id } });
    await auditDuringJudging(tx, pageant, actorOf(user), {
      action: "SETUP_CHANGED",
      eventId: existing.eventId,
      subject: `Deleted award: ${existing.name}`,
      before: describeAward({ ...existing, ageGroupIds: existing.ageGroups.map((g) => g.ageGroupId) }, found),
      after: "Deleted",
    });
    return { ok: true };
  });
  if (result.error) return result;
  refresh(pageantId);
  return result;
}

/** Swaps the award with its neighbour. Order matters: exclusive awards skip winners of awards above. */
export async function moveAward(pageantId, awardId, direction, _prev, _formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  if (typeof awardId !== "string" || !["up", "down"].includes(direction)) return { error: "Invalid move." };

  const result = await db.$transaction(async (tx) => {
    const siblings = await tx.award.findMany({
      where: { pageantId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    });
    const index = siblings.findIndex((s) => s.id === awardId);
    if (index < 0) return notFoundError;
    const swapWith = direction === "up" ? index - 1 : index + 1;
    if (swapWith < 0 || swapWith >= siblings.length) return { ok: true };

    // Renumber 0..n-1 so duplicate sortOrder values from older data can't break the swap.
    const ordered = [...siblings];
    [ordered[index], ordered[swapWith]] = [ordered[swapWith], ordered[index]];
    for (const [i, s] of ordered.entries()) {
      await tx.award.update({ where: { id: s.id }, data: { sortOrder: i } });
    }
    await auditDuringJudging(tx, pageant, actorOf(user), {
      action: "SETUP_CHANGED",
      subject: "Award order",
      before: siblings.map((s) => s.name).join(", "),
      after: ordered.map((s) => s.name).join(", "),
    });
    return { ok: true, changed: true };
  });
  if (result.error) return result;
  if (result.changed) refresh(pageantId);
  return { ok: true };
}
