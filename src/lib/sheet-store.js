import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { ageOn, eligibilityDate } from "./age";
import { photoUrl } from "./photos";
import { scoresContestantIn, validateSection } from "./sheet";
import { sectionKey } from "./sheet-sync";

// Loading and saving the judge's score sheet (see src/lib/sheet.js for the plain shapes used here).

const ORDER = [{ sortOrder: "asc" }, { id: "asc" }];

/** Categories in setup order, shaped for src/lib/sheet.js and the client sheet. */
export async function loadCategories(pageantId) {
  const events = await db.event.findMany({
    where: { pageantId },
    orderBy: ORDER,
    include: {
      criteria: { orderBy: ORDER },
      checklist: { orderBy: ORDER, select: { id: true, label: true } },
      quickComments: { orderBy: ORDER, select: { id: true, text: true } },
      ageGroups: { select: { ageGroupId: true } },
    },
  });
  // Compulsory categories first, then optional events, each in the director's order. (Reordering
  // numbers each kind on its own, so sortOrder alone could mix them.)
  const kindRank = (e) => (e.kind === "COMPULSORY" ? 0 : 1);
  events.sort((a, b) => kindRank(a) - kindRank(b));
  return events.map((e) => ({
    id: e.id,
    name: e.name,
    description: e.description,
    kind: e.kind,
    weight: e.weight,
    allAgeGroups: e.allAgeGroups,
    ageGroupIds: e.ageGroups.map((l) => l.ageGroupId),
    criteria: e.criteria.map(({ id, name, description, minScore, maxScore, step, weight }) => ({
      id,
      name,
      description,
      minScore,
      maxScore,
      step,
      weight,
    })),
    checklist: e.checklist,
    comments: e.quickComments,
  }));
}

/** Registered contestants in stage order: by division order, then contestant number. */
export async function loadRoster(pageantId) {
  const [divisions, contestants] = await Promise.all([
    db.ageGroup.findMany({ where: { pageantId }, orderBy: ORDER }),
    db.contestant.findMany({
      where: { pageantId, registeredAt: { not: null } },
      orderBy: [{ contestantNumber: "asc" }, { createdAt: "asc" }],
      include: { events: { select: { eventId: true } } },
    }),
  ]);
  const index = new Map(divisions.map((d, i) => [d.id, i]));
  const ordered = [...contestants].sort((a, b) => (index.get(a.ageGroupId) ?? 1e9) - (index.get(b.ageGroupId) ?? 1e9));
  return {
    divisions,
    contestants: ordered.map((c) => ({ ...c, enteredEventIds: c.events.map((e) => e.eventId) })),
  };
}

/**
 * A short fingerprint of everything that decides what's on a judge's sheet: who is competing, in
 * which division and optional events, and each category's scores, ranges and checklist. A sheet that
 * was loaded with a different fingerprint is out of date and should be refreshed.
 */
export function rosterVersion(categories, contestants) {
  const shape = {
    c: contestants.map((c) => [c.id, c.ageGroupId, c.contestantNumber, [...c.enteredEventIds].sort()]),
    e: categories.map((e) => [
      e.id,
      e.kind,
      e.allAgeGroups,
      [...e.ageGroupIds].sort(),
      e.criteria.map((c) => [c.id, c.minScore, c.maxScore, c.step]),
      e.checklist.map((i) => i.id),
    ]),
  };
  return createHash("sha256").update(JSON.stringify(shape)).digest("base64url").slice(0, 16);
}

export async function currentRosterVersion(pageantId) {
  const [categories, { contestants }] = await Promise.all([loadCategories(pageantId), loadRoster(pageantId)]);
  return rosterVersion(categories, contestants);
}

/** Everything the judge's sheet needs, as plain objects for the client component. */
export async function loadJudgeSheet({ judge, pageant }) {
  const [categories, { divisions, contestants }, questions, generalComments, sections] = await Promise.all([
    loadCategories(pageant.id),
    loadRoster(pageant.id),
    db.question.findMany({ where: { pageantId: pageant.id }, orderBy: ORDER }),
    db.quickComment.findMany({
      where: { pageantId: pageant.id, eventId: null },
      orderBy: ORDER,
      select: { id: true, text: true },
    }),
    loadSections(judge.id, pageant.id),
  ]);
  const answers = await db.answer.findMany({
    where: { contestantId: { in: contestants.map((c) => c.id) } },
    select: { contestantId: true, questionId: true, value: true },
  });
  const answersBy = new Map();
  for (const a of answers) answersBy.set(`${a.contestantId}:${a.questionId}`, a.value);
  const onDate = eligibilityDate(pageant);

  return {
    divisions: divisions.map(({ id, name }) => ({ id, name })),
    events: categories,
    generalComments,
    contestants: contestants.map((c) => ({
      id: c.id,
      number: c.contestantNumber,
      name: c.displayName,
      ageGroupId: c.ageGroupId,
      enteredEventIds: c.enteredEventIds,
      photoUrl: photoUrl(c),
      age: c.dateOfBirth ? ageOn(c.dateOfBirth, onDate) : null,
      answers: questions.map((q) => ({ id: q.id, prompt: q.prompt, value: answersBy.get(`${c.id}:${q.id}`) ?? "" })),
    })),
    sections: Object.fromEntries(sections),
    roster: rosterVersion(categories, contestants),
  };
}

/**
 * This judge's saved work, keyed by sectionKey: { scores, ticks, comment, version }. Version 0 means
 * the section was saved before versions existed (or never synced from a tablet).
 */
export async function loadSections(judgeId, pageantId, only) {
  const where = { judgeId, contestant: { pageantId } };
  const [scores, ticks, feedback] = await Promise.all([
    db.score.findMany({
      where: only ? { ...where, contestantId: only.contestantId, criterion: { eventId: only.eventId } } : where,
      select: { contestantId: true, criterionId: true, value: true, criterion: { select: { eventId: true } } },
    }),
    db.checklistTick.findMany({
      where: only ? { ...where, contestantId: only.contestantId, checklistItem: { eventId: only.eventId } } : where,
      select: { contestantId: true, checklistItemId: true, checklistItem: { select: { eventId: true } } },
    }),
    db.feedback.findMany({
      where: only ? { ...where, contestantId: only.contestantId, eventId: only.eventId } : where,
      select: { contestantId: true, eventId: true, comment: true, clientUpdatedAt: true },
    }),
  ]);
  const sections = new Map();
  const section = (contestantId, eventId) => {
    const key = sectionKey(contestantId, eventId);
    if (!sections.has(key)) sections.set(key, { scores: {}, ticks: [], comment: "", version: 0 });
    return sections.get(key);
  };
  for (const s of scores) section(s.contestantId, s.criterion.eventId).scores[s.criterionId] = s.value;
  for (const t of ticks) section(t.contestantId, t.checklistItem.eventId).ticks.push(t.checklistItemId);
  for (const f of feedback) {
    const sec = section(f.contestantId, f.eventId);
    sec.comment = f.comment;
    sec.version = f.clientUpdatedAt ? f.clientUpdatedAt.getTime() : 0;
  }
  for (const sec of sections.values()) sec.ticks.sort();
  return sections;
}

class Stale extends Error {}

const CLOCK_TOLERANCE_MS = 60_000;

/**
 * Saves sections sent from a judge's tablet. Each one is saved on its own (one bad section doesn't
 * block the rest) and only if it's newer than what the server has: last write wins, per section.
 *
 * Returns [{ key, outcome: "saved" | "stale" | "rejected", reason?, server? }].
 */
export async function saveSections({ judge, pageant, entries, now = Date.now() }) {
  const [categories, { contestants }] = await Promise.all([loadCategories(pageant.id), loadRoster(pageant.id)]);
  const eventsById = new Map(categories.map((e) => [e.id, e]));
  const contestantsById = new Map(contestants.map((c) => [c.id, c]));
  const results = [];

  for (const entry of entries) {
    const key = sectionKey(entry.contestantId, entry.eventId);
    const event = eventsById.get(entry.eventId);
    const contestant = contestantsById.get(entry.contestantId);
    if (!event || !contestant) {
      results.push({ key, outcome: "rejected", reason: "This contestant or category is no longer in the pageant. Reload the page." });
      continue;
    }
    if (!scoresContestantIn(event, contestant)) {
      results.push({
        key,
        outcome: "rejected",
        reason: `${contestant.displayName} isn't competing in ${event.name} any more. Reload the page.`,
      });
      continue;
    }
    const checked = validateSection(event, entry);
    if (checked.error) {
      results.push({ key, outcome: "rejected", reason: checked.error });
      continue;
    }
    const { scores, cleared, ticks, comment } = checked.data;
    // Tablets stamp versions in server time (corrected for their clock), so this only catches a
    // version far in the future, which mustn't win over every later edit from other devices.
    const version = new Date(Math.min(entry.version, now + CLOCK_TOLERANCE_MS));
    const ids = { judgeId: judge.id, contestantId: contestant.id };

    try {
      await db.$transaction(async (tx) => {
        // Compare-and-set on the section's version, so two requests can't both win.
        const claimed = await tx.feedback.updateMany({
          where: {
            ...ids,
            eventId: event.id,
            OR: [{ clientUpdatedAt: null }, { clientUpdatedAt: { lt: version } }],
          },
          data: { comment, clientUpdatedAt: version },
        });
        if (claimed.count === 0) {
          const existing = await tx.feedback.findUnique({
            where: { judgeId_contestantId_eventId: { ...ids, eventId: event.id } },
            select: { id: true },
          });
          if (existing) throw new Stale();
          await tx.feedback.create({ data: { ...ids, eventId: event.id, comment, clientUpdatedAt: version } });
        }
        for (const { criterionId, value } of scores) {
          await tx.score.upsert({
            where: { judgeId_contestantId_criterionId: { ...ids, criterionId } },
            create: { ...ids, criterionId, value },
            update: { value },
          });
        }
        if (cleared.length) await tx.score.deleteMany({ where: { ...ids, criterionId: { in: cleared } } });
        // Ticks are replaced as a set for this category.
        const itemIds = event.checklist.map((i) => i.id);
        await tx.checklistTick.deleteMany({
          where: { ...ids, checklistItemId: { in: itemIds.filter((id) => !ticks.includes(id)) } },
        });
        for (const checklistItemId of ticks) {
          await tx.checklistTick.upsert({
            where: { judgeId_contestantId_checklistItemId: { ...ids, checklistItemId } },
            create: { ...ids, checklistItemId },
            update: {},
          });
        }
      });
      results.push({ key, outcome: "saved" });
    } catch (error) {
      // P2002: another request created this section first; treat it like any newer copy.
      if (!(error instanceof Stale) && error?.code !== "P2002") throw error;
      const server = (await loadSections(judge.id, pageant.id, { contestantId: contestant.id, eventId: event.id })).get(key);
      if (server?.version === version.getTime()) {
        // The same copy was saved before (its reply was lost), so nothing changed.
        results.push({ key, outcome: "saved" });
      } else {
        results.push({ key, outcome: "stale", server: server ?? { scores: {}, ticks: [], comment: "", version: 0 } });
      }
    }
  }

  await db.judge.update({ where: { id: judge.id }, data: { lastSyncedAt: new Date(now) } });
  return { results, roster: rosterVersion(categories, contestants) };
}
