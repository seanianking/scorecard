"use server";

// Director-only configuration: divisions, bio questions, categories (with their scores, required
// checklist and canned comments), the default score range and the general quick comments.
// Every child record is looked up scoped to the pageant so IDs from another pageant are rejected.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { auditDuringJudging, resultsLocked } from "@/lib/audit";
import { parseTieBreaks } from "@/lib/tabulation";
import { requireDirector } from "@/lib/access";
import { QUESTION_TYPES } from "@/lib/constants";
import { DEFAULT_QUICK_COMMENTS, QUICK_COMMENT_LIMIT, QUICK_COMMENT_MAX_LENGTH } from "@/lib/quick-comments";
import { describeScale, isValidScore, roundTo, sameScale, scaleOf, scaleProblems, SCALE_LIMITS } from "@/lib/scales";
import { COMPULSORY, OPTIONAL } from "@/lib/sheet";
import { DEFAULT_CRITERION_NAME } from "@/lib/templates";
import { CHECKLIST_LIMIT, CHECKLIST_MAX_LENGTH, CRITERIA_LIMIT } from "@/components/manage/CategoryLimits";
import { checkbox, numberField, optionalText, parseForm, text } from "@/lib/validation";

// Setup changes show up in the director's pages, on judges' sheets and in contestant registration.
function refresh(pageantId) {
  for (const area of ["manage", "judge", "compete"]) revalidatePath(`/${area}/${pageantId}`, "layout");
}

const notFoundError = { error: "That item no longer exists. Refresh the page." };
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function nextSortOrder(model, where) {
  const last = await db[model].findFirst({ where, orderBy: { sortOrder: "desc" } });
  return (last?.sortOrder ?? -1) + 1;
}

// A blank number box means "not set", not 0 (z.coerce.number("") is 0).
const blankTo = (fallback) => (v) => (v == null || (typeof v === "string" && v.trim() === "") ? fallback : v);

const optionalAge = (label) =>
  z.preprocess(
    blankTo(null),
    z.coerce
      .number({ error: `${label} must be a number` })
      .int(`${label} must be a whole number`)
      .min(0, `${label} must be 0 or more`)
      .max(120, `${label} must be at most 120`)
      .nullable(),
  );

const requiredNumber = (label, min, max) =>
  z.preprocess(
    blankTo(undefined),
    z
      .unknown()
      .refine((v) => v !== undefined, `${label} is required`)
      .pipe(numberField(label, min, max)),
  );

const scaleFields = {
  minScore: requiredNumber("Min", 0, SCALE_LIMITS.maxValue),
  maxScore: requiredNumber("Max", 0, SCALE_LIMITS.maxValue),
  step: requiredNumber("Step", 0, SCALE_LIMITS.maxValue),
};

function scaleError(scale, prefix = "Score range") {
  const problems = scaleProblems(scale);
  return problems.length ? { error: `${prefix}: ${problems[0]}.` } : null;
}

// ---------- Score integrity ----------

// Counts scores already entered that wouldn't be valid on `scale`.
async function countMisfits(client, where, scale) {
  const scores = await client.score.findMany({ where, select: { value: true } });
  return scores.filter((s) => !isValidScore(s.value, scale)).length;
}

function misfitError(count, scale) {
  const them = count === 1 ? "it" : "them";
  return {
    error: `${plural(count, "score")} already entered ${count === 1 ? "doesn't" : "don't"} fit ${describeScale(scale)}. Choose a range that includes ${them}, or ask the judges to rescore ${them} first.`,
  };
}

// ---------- Divisions (AgeGroup) ----------

const divisionSchema = z
  .object({
    name: text("Division name", 80),
    minAge: optionalAge("Minimum age"),
    maxAge: optionalAge("Maximum age"),
  })
  .refine((v) => v.minAge == null || v.maxAge == null || v.minAge <= v.maxAge, {
    message: "The minimum age is higher than the maximum.",
  });

async function duplicateDivision(pageantId, name, exceptId) {
  const existing = await db.ageGroup.findMany({ where: { pageantId }, select: { id: true, name: true } });
  return existing.some((d) => d.id !== exceptId && sameName(d.name, name));
}

export async function addAgeGroup(pageantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(divisionSchema, formData);
  if (error) return { error };
  if (await duplicateDivision(pageantId, data.name)) return { error: `There's already a division named “${data.name}”.` };
  await db.ageGroup.create({
    data: { ...data, pageantId, sortOrder: await nextSortOrder("ageGroup", { pageantId }) },
  });
  refresh(pageantId);
  return { ok: true };
}

export async function updateAgeGroup(pageantId, id, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(divisionSchema, formData);
  if (error) return { error };
  if (await duplicateDivision(pageantId, data.name, id)) {
    return { error: `There's already a division named “${data.name}”.` };
  }
  const { count } = await db.ageGroup.updateMany({ where: { id, pageantId }, data });
  if (!count) return notFoundError;
  refresh(pageantId);
  return { ok: true, message: "Saved." };
}

export async function deleteAgeGroup(pageantId, id) {
  await requireDirector(pageantId);
  const division = await db.ageGroup.findFirst({ where: { id, pageantId } });
  if (!division) return notFoundError;
  const inUse = await db.contestant.count({ where: { ageGroupId: id, pageantId } });
  if (inUse) {
    return {
      error: `${plural(inUse, "contestant is", "contestants are")} registered in ${division.name}. Move them to another division (or remove them) first, then delete it.`,
    };
  }
  // Links from categories (EventAgeGroup) cascade away with the division.
  await db.ageGroup.deleteMany({ where: { id, pageantId } });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Bio questions ----------

const questionSchema = z.object({
  prompt: text("Question", 500),
  type: z.enum(Object.keys(QUESTION_TYPES), { error: "Choose a question type" }),
  required: checkbox,
});

export async function addQuestion(pageantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(questionSchema, formData);
  if (error) return { error };
  await db.question.create({
    data: { ...data, pageantId, sortOrder: await nextSortOrder("question", { pageantId }) },
  });
  refresh(pageantId);
  return { ok: true };
}

export async function updateQuestion(pageantId, id, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(questionSchema, formData);
  if (error) return { error };
  const { count } = await db.question.updateMany({ where: { id, pageantId }, data });
  if (!count) return notFoundError;
  refresh(pageantId);
  return { ok: true, message: "Saved." };
}

export async function deleteQuestion(pageantId, id) {
  await requireDirector(pageantId);
  await db.question.deleteMany({ where: { id, pageantId } });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Default score range ----------

const defaultScaleSchema = z.object(scaleFields);

export async function updateDefaultScale(pageantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(defaultScaleSchema, formData);
  if (error) return { error };
  const scale = { min: data.minScore, max: data.maxScore, step: data.step };
  const invalid = scaleError(scale, "Default score range");
  if (invalid) return invalid;
  await db.pageant.update({
    where: { id: pageantId },
    data: { defaultScaleMin: scale.min, defaultScaleMax: scale.max, defaultScaleStep: scale.step },
  });
  refresh(pageantId);
  return { ok: true, message: "Saved. New categories will start with this range." };
}

// Sets every score in every category and optional event to the saved default range.
export async function applyDefaultScale(pageantId) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const scale = { min: pageant.defaultScaleMin, max: pageant.defaultScaleMax, step: pageant.defaultScaleStep };
  const invalid = scaleError(scale, "Default score range");
  if (invalid) return invalid;

  const where = { event: { pageantId } };
  const result = await db.$transaction(async (tx) => {
    const misfits = await countMisfits(tx, { criterion: where }, scale);
    if (misfits) return misfitError(misfits, scale);
    const { count } = await tx.criterion.updateMany({
      where,
      data: { minScore: scale.min, maxScore: scale.max, step: scale.step },
    });
    await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
      action: "SETUP_CHANGED",
      subject: "Every score's range",
      after: describeScale(scale),
    });
    return { ok: true, count };
  });
  if (result.error) return result;
  refresh(pageantId);
  return { ok: true, message: `Every score now uses ${describeScale(scale)}.` };
}

// ---------- Categories and optional events (Event) ----------

const KINDS = [COMPULSORY, OPTIONAL];
const kindName = (kind) => (kind === OPTIONAL ? "optional event" : "category");

const weightField = z.preprocess(blankTo("0"), numberField("Weight", 0, 100));

const addEventSchema = z.object({
  name: text("Name", 120),
  weight: weightField.optional().default(0),
});

async function duplicateEvent(pageantId, kind, name, exceptId) {
  const existing = await db.event.findMany({ where: { pageantId, kind }, select: { id: true, name: true } });
  return existing.some((e) => e.id !== exceptId && sameName(e.name, name));
}

export async function addEvent(pageantId, kind, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  if (!KINDS.includes(kind)) return { error: "Invalid category type." };
  const { data, error } = parseForm(addEventSchema, formData);
  if (error) return { error };
  if (await duplicateEvent(pageantId, kind, data.name)) {
    return { error: `There's already ${kind === OPTIONAL ? "an optional event" : "a category"} named “${data.name}”.` };
  }
  const sortOrder = await nextSortOrder("event", { pageantId });
  await db.$transaction(async (tx) => {
  const created = await tx.event.create({
    data: {
      pageantId,
      name: data.name,
      kind,
      weight: kind === COMPULSORY ? data.weight : 0,
      allAgeGroups: true,
      sortOrder,
      criteria: {
        create: {
          name: DEFAULT_CRITERION_NAME,
          minScore: pageant.defaultScaleMin,
          maxScore: pageant.defaultScaleMax,
          step: pageant.defaultScaleStep,
          weight: 1,
          sortOrder: 0,
        },
      },
    },
  });
  await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
    action: "SETUP_CHANGED",
    eventId: created.id,
    subject: `New ${kindName(kind)}: ${data.name}`,
    after: kind === COMPULSORY ? `${data.weight}% of total` : "Optional event",
  });
  });
  refresh(pageantId);
  return { ok: true };
}

const updateEventSchema = z.object({
  name: text("Name", 120),
  description: optionalText(1000),
  weight: weightField.optional().default(0),
  allAgeGroups: checkbox,
});

const idList = z.array(z.string().min(1).max(64)).max(200);

export async function updateEvent(pageantId, id, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const event = await db.event.findFirst({ where: { id, pageantId }, include: { ageGroups: { select: { ageGroupId: true } } } });
  if (!event) return notFoundError;
  const { data, error } = parseForm(updateEventSchema, formData);
  if (error) return { error };
  const picked = idList.safeParse(formData.getAll("ageGroupId"));
  if (!picked.success) return { error: "Choose divisions from the list." };

  if (await duplicateEvent(pageantId, event.kind, data.name, id)) {
    return { error: `There's already ${event.kind === OPTIONAL ? "an optional event" : "a category"} named “${data.name}”.` };
  }

  const ids = [...new Set(picked.data)];
  const valid = await db.ageGroup.findMany({ where: { pageantId, id: { in: ids } }, select: { id: true } });
  if (valid.length !== ids.length) return { error: "One of those divisions no longer exists. Refresh the page." };

  // The form shows weights to 2 decimal places; saving it unchanged keeps the exact stored weight
  // (migrated weights such as 33.333…%) rather than rounding it.
  const weight = event.kind === COMPULSORY ? (data.weight === roundTo(event.weight, 2) ? event.weight : data.weight) : 0;
  const divisionNames = async (all, list) => {
    if (all) return "All divisions";
    const rows = await db.ageGroup.findMany({ where: { pageantId, id: { in: list } }, select: { name: true } });
    return rows.map((r) => r.name).join(", ") || "No divisions";
  };
  const describe = (w, divisions) => [event.kind === COMPULSORY ? `${roundTo(w, 2)}% of total` : null, divisions].filter(Boolean).join(" · ");
  const before = describe(event.weight, await divisionNames(event.allAgeGroups, event.ageGroups.map((l) => l.ageGroupId)));
  const after = describe(weight, await divisionNames(data.allAgeGroups, ids));

  await db.$transaction(async (tx) => {
    await tx.event.update({
      where: { id },
      data: { name: data.name, description: data.description, weight, allAgeGroups: data.allAgeGroups },
    });
    // The ticked divisions are kept even with "All divisions" on, so unticking it restores them.
    await tx.eventAgeGroup.deleteMany({ where: { eventId: id } });
    await tx.eventAgeGroup.createMany({ data: ids.map((ageGroupId) => ({ eventId: id, ageGroupId })) });
    if (before !== after || event.name !== data.name) {
      await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
        action: "SETUP_CHANGED",
        eventId: id,
        subject: data.name === event.name ? data.name : `${event.name} (renamed ${data.name})`,
        before,
        after,
      });
    }
  });
  refresh(pageantId);
  return { ok: true, message: "Saved." };
}

export async function deleteEvent(pageantId, id) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  // Criteria, scores, feedback, checklist, canned comments and entries cascade with the event.
  await db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({ where: { id, pageantId }, select: { name: true } });
    if (!event) return;
    const scores = await tx.score.count({ where: { criterion: { eventId: id } } });
    const awards = await tx.award.count({ where: { pageantId, eventId: id } });
    await tx.event.delete({ where: { id } });
    // Take it out of the tie-break order too.
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { tieBreakEventIds: true } });
    const tieBreaks = parseTieBreaks(current?.tieBreakEventIds);
    if (tieBreaks.includes(id)) {
      await tx.pageant.update({
        where: { id: pageantId },
        data: { tieBreakEventIds: JSON.stringify(tieBreaks.filter((t) => t !== id)) },
      });
    }
    await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
      action: "SETUP_CHANGED",
      eventId: id,
      subject: `Deleted ${event.name}`,
      before: `${scores} score${scores === 1 ? "" : "s"} entered`,
      after: awards ? `Deleted, with its scores and ${awards} award${awards === 1 ? "" : "s"}` : "Deleted, with its scores",
    });
  });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Scores within a category (Criterion) ----------

const criterionSchema = z.object({
  name: text("Score name", 120),
  description: optionalText(1000),
  ...scaleFields,
  weight: z.preprocess(blankTo("1"), numberField("Weight", 0.1, 100)),
});

export async function addCriterion(pageantId, eventId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const event = await db.event.findFirst({
    where: { id: eventId, pageantId },
    include: { criteria: { orderBy: [{ sortOrder: "desc" }, { id: "desc" }], take: 1 } },
  });
  if (!event) return notFoundError;
  const { data, error } = parseForm(z.object({ name: text("Score name", 120) }), formData);
  if (error) return { error };
  const existingCount = await db.criterion.count({ where: { eventId } });
  if (existingCount >= CRITERIA_LIMIT) return { error: `A category can have up to ${CRITERIA_LIMIT} scores.` };

  // A new sub-score starts with the same range as the category's other scores.
  const like = event.criteria[0];
  const scale = like ? scaleOf(like) : { min: pageant.defaultScaleMin, max: pageant.defaultScaleMax, step: pageant.defaultScaleStep };
  await db.$transaction(async (tx) => {
    await tx.criterion.create({
      data: {
        eventId,
        name: data.name,
        minScore: scale.min,
        maxScore: scale.max,
        step: scale.step,
        weight: 1,
        sortOrder: (like?.sortOrder ?? -1) + 1,
      },
    });
    await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
      action: "SETUP_CHANGED",
      eventId,
      subject: `${event.name}: new score "${data.name}"`,
      after: describeScale(scale),
    });
  });
  refresh(pageantId);
  return { ok: true };
}

export async function updateCriterion(pageantId, id, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const criterion = await db.criterion.findFirst({ where: { id, event: { pageantId } }, include: { event: { select: { name: true } } } });
  if (!criterion) return notFoundError;
  const { data, error } = parseForm(criterionSchema, formData);
  if (error) return { error };
  const scale = { min: data.minScore, max: data.maxScore, step: data.step };
  const invalid = scaleError(scale);
  if (invalid) return invalid;

  const result = await db.$transaction(async (tx) => {
    if (!sameScale(scale, scaleOf(criterion))) {
      const misfits = await countMisfits(tx, { criterionId: id }, scale);
      if (misfits) return misfitError(misfits, scale);
    }
    await tx.criterion.update({ where: { id }, data });
    const describe = (c) => `${describeScale(scaleOf(c))}, weight ×${c.weight}`;
    const before = describe(criterion);
    const after = describe({ ...data });
    if (before !== after) {
      await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
        action: "SETUP_CHANGED",
        eventId: criterion.eventId,
        subject: `${criterion.event.name}: ${data.name}`,
        before,
        after,
      });
    }
    return { ok: true };
  });
  if (result.error) return result;
  refresh(pageantId);
  return { ok: true, message: "Saved." };
}

export async function deleteCriterion(pageantId, id) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const criterion = await db.criterion.findFirst({ where: { id, event: { pageantId } }, include: { event: { select: { name: true } } } });
  if (!criterion) return notFoundError;
  const siblings = await db.criterion.count({ where: { eventId: criterion.eventId } });
  if (siblings <= 1) {
    return { error: "A category needs at least one score. To remove it entirely, delete the category." };
  }
  await db.$transaction(async (tx) => {
    const scores = await tx.score.count({ where: { criterionId: id } });
    await tx.criterion.delete({ where: { id } });
    await auditDuringJudging(tx, pageant, { id: user.id, name: user.name }, {
      action: "SETUP_CHANGED",
      eventId: criterion.eventId,
      subject: `${criterion.event.name}: deleted score "${criterion.name}"`,
      before: `${scores} score${scores === 1 ? "" : "s"} entered`,
      after: "Deleted, with its scores",
    });
  });
  refresh(pageantId);
  return { ok: true };
}

// ---------- Lists edited as a whole (required checklist, canned comments) ----------

const listSchema = z.object({
  ids: z.array(z.string().max(64)).max(500),
  labels: z.array(z.string().max(2000)).max(500),
});

/**
 * Reads ListEditor's repeated itemId/itemLabel fields. Drops blank rows and case-insensitive
 * duplicates (keeping the first). Returns { items: [{ id|null, label }], dropped } or { error }.
 */
function readList(formData, { noun, maxItems, maxLength }) {
  const parsed = listSchema.safeParse({ ids: formData.getAll("itemId"), labels: formData.getAll("itemLabel") });
  if (!parsed.success || parsed.data.ids.length !== parsed.data.labels.length) {
    return { error: "Something went wrong reading the list. Refresh the page and try again." };
  }
  const seen = new Set();
  const items = [];
  let dropped = 0;
  parsed.data.labels.forEach((raw, i) => {
    const label = raw.trim();
    if (!label) return;
    const key = label.toLowerCase();
    if (seen.has(key)) {
      dropped++;
      return;
    }
    seen.add(key);
    items.push({ id: parsed.data.ids[i] || null, label });
  });
  const tooLong = items.find((item) => item.label.length > maxLength);
  if (tooLong) return { error: `“${tooLong.label.slice(0, 40)}…” is too long. Keep each ${noun} to ${maxLength} characters.` };
  if (items.length > maxItems) return { error: `You can have up to ${maxItems} ${noun}s here.` };
  return { items, dropped };
}

/**
 * Replaces a list with `items`: rows whose id already belongs to this list keep their id (so
 * checklist ticks survive a rename), new rows are created, missing rows are deleted, and the
 * order is saved.
 */
async function saveList({ model, field, scope, items }) {
  const existing = await db[model].findMany({ where: scope, select: { id: true } });
  const owned = new Set(existing.map((r) => r.id));
  const kept = new Set();
  const writes = [];
  items.forEach((item, sortOrder) => {
    if (item.id && owned.has(item.id) && !kept.has(item.id)) {
      kept.add(item.id);
      writes.push(db[model].update({ where: { id: item.id }, data: { [field]: item.label, sortOrder } }));
    } else {
      writes.push(db[model].create({ data: { ...scope, [field]: item.label, sortOrder } }));
    }
  });
  const removed = [...owned].filter((id) => !kept.has(id));
  await db.$transaction([db[model].deleteMany({ where: { ...scope, id: { in: removed } } }), ...writes]);
}

function savedMessage(dropped) {
  return dropped ? `Saved. Removed ${plural(dropped, "duplicate")}.` : "Saved.";
}

export async function saveChecklist(pageantId, eventId, _prev, formData) {
  await requireDirector(pageantId);
  const event = await db.event.findFirst({ where: { id: eventId, pageantId }, select: { id: true } });
  if (!event) return notFoundError;
  const list = readList(formData, { noun: "checklist item", maxItems: CHECKLIST_LIMIT, maxLength: CHECKLIST_MAX_LENGTH });
  if (list.error) return list;
  await saveList({ model: "checklistItem", field: "label", scope: { eventId }, items: list.items });
  refresh(pageantId);
  return { ok: true, message: savedMessage(list.dropped) };
}

export async function saveCategoryComments(pageantId, eventId, _prev, formData) {
  await requireDirector(pageantId);
  const event = await db.event.findFirst({ where: { id: eventId, pageantId }, select: { id: true } });
  if (!event) return notFoundError;
  const list = readList(formData, { noun: "comment", maxItems: QUICK_COMMENT_LIMIT, maxLength: QUICK_COMMENT_MAX_LENGTH });
  if (list.error) return list;
  await saveList({ model: "quickComment", field: "text", scope: { pageantId, eventId }, items: list.items });
  refresh(pageantId);
  return { ok: true, message: savedMessage(list.dropped) };
}

// ---------- General quick comments (eventId null: offered in every category) ----------

const quickCommentSchema = z.object({ text: text("Comment", QUICK_COMMENT_MAX_LENGTH) });
const generalList = (pageantId) => ({ pageantId, eventId: null });

async function duplicateComment(pageantId, value, exceptId) {
  const existing = await db.quickComment.findMany({ where: generalList(pageantId), select: { id: true, text: true } });
  return existing.some((c) => c.id !== exceptId && sameName(c.text, value));
}

export async function addQuickComment(pageantId, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(quickCommentSchema, formData);
  if (error) return { error };
  if ((await db.quickComment.count({ where: generalList(pageantId) })) >= QUICK_COMMENT_LIMIT) {
    return { error: `You can have up to ${QUICK_COMMENT_LIMIT} quick comments.` };
  }
  if (await duplicateComment(pageantId, data.text)) return { error: "That comment is already in the list." };
  await db.quickComment.create({
    data: { ...data, ...generalList(pageantId), sortOrder: await nextSortOrder("quickComment", generalList(pageantId)) },
  });
  refresh(pageantId);
  return { ok: true };
}

export async function updateQuickComment(pageantId, id, _prev, formData) {
  await requireDirector(pageantId);
  const { data, error } = parseForm(quickCommentSchema, formData);
  if (error) return { error };
  if (await duplicateComment(pageantId, data.text, id)) return { error: "That comment is already in the list." };
  const { count } = await db.quickComment.updateMany({ where: { id, ...generalList(pageantId) }, data });
  if (!count) return notFoundError;
  refresh(pageantId);
  return { ok: true, message: "Saved." };
}

export async function deleteQuickComment(pageantId, id) {
  await requireDirector(pageantId);
  await db.quickComment.deleteMany({ where: { id, ...generalList(pageantId) } });
  refresh(pageantId);
  return { ok: true };
}

// Adds any of the suggested defaults that aren't already in the general list.
export async function addSuggestedQuickComments(pageantId) {
  await requireDirector(pageantId);
  const where = generalList(pageantId);
  const existing = await db.quickComment.findMany({ where, select: { text: true } });
  const have = new Set(existing.map((c) => c.text.trim().toLowerCase()));
  const missing = DEFAULT_QUICK_COMMENTS.filter((t) => !have.has(t.toLowerCase()));
  if (!missing.length) return { ok: true, message: "All suggested comments are already in your list." };
  if (existing.length + missing.length > QUICK_COMMENT_LIMIT) {
    return { error: `Adding these would go over the ${QUICK_COMMENT_LIMIT}-comment limit.` };
  }
  let order = await nextSortOrder("quickComment", where);
  await db.quickComment.createMany({ data: missing.map((t) => ({ ...where, text: t, sortOrder: order++ })) });
  refresh(pageantId);
  return { ok: true, message: `Added ${plural(missing.length, "suggested comment")}.` };
}

// ---------- Reordering ----------

// Each model: how to find the item within this pageant, and which list it's ordered within.
const ORDERABLE = {
  ageGroup: {
    find: (pageantId, id) => db.ageGroup.findFirst({ where: { id, pageantId } }),
    siblings: (pageantId) => ({ pageantId }),
  },
  question: {
    find: (pageantId, id) => db.question.findFirst({ where: { id, pageantId } }),
    siblings: (pageantId) => ({ pageantId }),
  },
  event: {
    find: (pageantId, id) => db.event.findFirst({ where: { id, pageantId } }),
    siblings: (pageantId, item) => ({ pageantId, kind: item.kind }),
  },
  quickComment: {
    find: (pageantId, id) => db.quickComment.findFirst({ where: { id, pageantId } }),
    siblings: (pageantId, item) => ({ pageantId, eventId: item.eventId }),
  },
  criterion: {
    find: (pageantId, id) => db.criterion.findFirst({ where: { id, event: { pageantId } } }),
    siblings: (_pageantId, item) => ({ eventId: item.eventId }),
  },
};

export async function moveItem(pageantId, model, id, direction) {
  await requireDirector(pageantId);
  if (!Object.hasOwn(ORDERABLE, model) || typeof id !== "string" || !["up", "down"].includes(direction)) {
    return { error: "Invalid move." };
  }

  const spec = ORDERABLE[model];
  const item = await spec.find(pageantId, id);
  if (!item) return notFoundError;

  const siblings = await db[model].findMany({
    where: spec.siblings(pageantId, item),
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const index = siblings.findIndex((s) => s.id === id);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= siblings.length) return { ok: true };

  // Renumber so duplicate sortOrder values from older data can't break the swap.
  const ordered = [...siblings];
  [ordered[index], ordered[swapWith]] = [ordered[swapWith], ordered[index]];
  await db.$transaction(
    ordered.map((s, i) => db[model].update({ where: { id: s.id }, data: { sortOrder: i } })),
  );
  refresh(pageantId);
  return { ok: true };
}
