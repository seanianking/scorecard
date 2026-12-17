import "server-only";
import { photoDeclinedIds } from "./photo-consent";
import { createHash } from "node:crypto";
import { db } from "./db";
import { ageOn, eligibilityDate } from "./age";
import { photoUrl } from "./photos";
import { validateSection } from "./sheet";
import { sectionKey } from "./sheet-sync";
import { judgeHasCategory, judgeHasDivision, judgeProgress, judgeScores } from "./assignments";
import { AUDIT, audit, contestantLabel } from "./audit";
import { formatScore, scaleOf } from "./scales";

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

/** A judge row with its assignments, in the shape src/lib/assignments.js uses. */
function toJudge(j) {
  return {
    id: j.id,
    userId: j.userId,
    name: j.user?.name ?? "",
    email: j.user?.email ?? "",
    allDivisions: j.allDivisions,
    allCategories: j.allCategories,
    ageGroupIds: (j.divisions ?? []).map((d) => d.ageGroupId).sort(),
    eventIds: (j.categories ?? []).map((e) => e.eventId).sort(),
    submittedAt: j.submittedAt,
    lastSyncedAt: j.lastSyncedAt,
    createdAt: j.createdAt,
  };
}

const JUDGE_INCLUDE = {
  user: { select: { name: true, email: true } },
  divisions: { select: { ageGroupId: true } },
  categories: { select: { eventId: true } },
};

/** Every judge on the pageant with their assignments, oldest first (Judge 1, 2, 3…). */
export async function loadJudges(pageantId) {
  const judges = await db.judge.findMany({
    where: { pageantId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: JUDGE_INCLUDE,
  });
  return judges.map(toJudge);
}

export async function loadJudge(judgeId) {
  const judge = await db.judge.findUnique({ where: { id: judgeId }, include: JUDGE_INCLUDE });
  return judge ? toJudge(judge) : null;
}

/**
 * The categories and contestants on this judge's sheet: their assigned categories, and contestants
 * in their assigned divisions who have at least one of those categories. With both lists narrowed
 * like this, scoresContestantIn (src/lib/sheet.js) gives the same answer as judgeScores.
 */
export function narrowToJudge(judge, categories, contestants) {
  const events = categories.filter((e) => judgeHasCategory(judge, e));
  const people = contestants.filter(
    (c) => judgeHasDivision(judge, c.ageGroupId) && events.some((e) => judgeScores(judge, e, c)),
  );
  return { events, contestants: people };
}

/**
 * A short fingerprint of everything that decides what's on a judge's sheet: who is competing, in
 * which division and optional events, each category's scores, ranges and checklist, and the judge's
 * own assignment and submission. A sheet loaded with a different fingerprint should be refreshed.
 */
export function rosterVersion(categories, contestants, judge) {
  const shape = {
    j: judge ? [judge.allDivisions, judge.allCategories, judge.ageGroupIds, judge.eventIds, Boolean(judge.submittedAt)] : null,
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

/** Everything the judge's sheet needs, as plain objects for the client component. */
export async function loadJudgeSheet({ judge: judgeRow, pageant }) {
  const [judge, allCategories, { divisions, contestants: everyone }, questions, generalComments, sections] = await Promise.all([
    loadJudge(judgeRow.id),
    loadCategories(pageant.id),
    loadRoster(pageant.id),
    db.question.findMany({ where: { pageantId: pageant.id }, orderBy: ORDER }),
    db.quickComment.findMany({
      where: { pageantId: pageant.id, eventId: null },
      orderBy: ORDER,
      select: { id: true, text: true },
    }),
    loadSections(judgeRow.id, pageant.id),
  ]);
  const { events: categories, contestants } = narrowToJudge(judge, allCategories, everyone);
  const answers = await db.answer.findMany({
    where: { contestantId: { in: contestants.map((c) => c.id) } },
    select: { contestantId: true, questionId: true, value: true },
  });
  const answersBy = new Map();
  for (const a of answers) answersBy.set(`${a.contestantId}:${a.questionId}`, a.value);
  const noPhoto = await photoDeclinedIds(contestants.map((c) => c.id));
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
      photoUrl: noPhoto.has(c.id) ? null : photoUrl(c),
      age: c.dateOfBirth ? ageOn(c.dateOfBirth, onDate) : null,
      answers: questions.map((q) => ({ id: q.id, prompt: q.prompt, value: answersBy.get(`${c.id}:${q.id}`) ?? "" })),
    })),
    sections: Object.fromEntries(sections),
    roster: rosterVersion(allCategories, everyone, judge),
    judge,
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

/** Judging closed, or this judge submitted, while a batch was being saved. */
export class SheetLocked extends Error {
  constructor(state) {
    super(state);
    this.state = state; // "submitted" | "closed"
  }
}

const CLOCK_TOLERANCE_MS = 60_000;

/** Change-log entries describing how one judge's section changed. */
function sectionChanges(event, before, after) {
  const changes = [];
  for (const c of event.criteria) {
    const was = before.scores.get(c.id) ?? null;
    const now = after.scores.has(c.id) ? after.scores.get(c.id) : after.cleared.includes(c.id) ? null : was;
    if (was === now) continue;
    const scale = scaleOf(c);
    const label = event.criteria.length > 1 ? ` (${c.name})` : "";
    changes.push({
      action: was == null ? "SCORE_SET" : now == null ? "SCORE_CLEARED" : "SCORE_CHANGED",
      label,
      before: was == null ? "" : formatScore(was, scale),
      after: now == null ? "" : formatScore(now, scale),
    });
  }
  if ((before.comment ?? "") !== after.comment) {
    changes.push({ action: "COMMENT_CHANGED", label: "", before: before.comment ?? "", after: after.comment });
  }
  const names = (ids) =>
    event.checklist
      .filter((i) => ids.includes(i.id))
      .map((i) => i.label)
      .join(", ");
  const wasTicks = [...before.ticks].sort();
  const nowTicks = [...after.ticks].sort();
  if (JSON.stringify(wasTicks) !== JSON.stringify(nowTicks)) {
    changes.push({ action: "CHECKLIST_CHANGED", label: "", before: names(wasTicks), after: names(nowTicks) });
  }
  return changes;
}

/**
 * Saves sections sent from a judge's tablet. Each one is saved on its own (one bad section doesn't
 * block the rest) and only if it's newer than what the server has: last write wins, per section.
 * Every change is written to the change log in the same transaction, with the judge as the actor.
 *
 * Returns { results: [{ key, outcome: "saved" | "stale" | "rejected", reason?, server?, unchanged? }], roster }.
 * `unchanged` marks a "saved" section the server already had at that exact version.
 *
 * `rejectFuture` (offline imports): refuse a version too far in the future instead of clamping it to
 * now. A clamped version is stamped with the import time, so a transfer file imported again later
 * would beat newer edits; a live sync can clamp safely because the tablet drops what's acknowledged.
 */
export async function saveSections({ judge: judgeRow, pageant, actor, entries, now = Date.now(), rejectFuture = false }) {
  const [judge, categories, { contestants }] = await Promise.all([
    loadJudge(judgeRow.id),
    loadCategories(pageant.id),
    loadRoster(pageant.id),
  ]);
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
    if (!judgeScores(judge, event, contestant)) {
      results.push({
        key,
        outcome: "rejected",
        reason: `You're not scoring ${contestant.displayName} in ${event.name} any more. Reload the page.`,
      });
      continue;
    }
    const checked = validateSection(event, entry);
    if (checked.error) {
      results.push({ key, outcome: "rejected", reason: checked.error });
      continue;
    }
    if (rejectFuture && entry.version > now + CLOCK_TOLERANCE_MS) {
      results.push({
        key,
        outcome: "rejected",
        reason: "This tablet's clock is ahead of the server's. Let the tablet sync when it's back online.",
      });
      continue;
    }
    const { scores, cleared, ticks, comment } = checked.data;
    // Tablets stamp versions in server time (corrected for their clock), so this only catches a
    // version far in the future, which mustn't win over every later edit from other devices.
    const version = new Date(Math.min(entry.version, now + CLOCK_TOLERANCE_MS));
    const ids = { judgeId: judge.id, contestantId: contestant.id };
    const criterionIds = event.criteria.map((c) => c.id);
    const itemIds = event.checklist.map((i) => i.id);

    try {
      await db.$transaction(async (tx) => {
        // Re-check the lock inside the transaction: the judge may have submitted (or judging closed)
        // since the request was checked, and nothing may be written after that.
        const open = await tx.judge.updateMany({
          where: { id: judge.id, submittedAt: null, pageant: { status: "JUDGING" } },
          data: { lastSyncedAt: new Date(now) },
        });
        if (open.count === 0) {
          const row = await tx.judge.findUnique({ where: { id: judge.id }, select: { submittedAt: true } });
          throw new SheetLocked(row?.submittedAt ? "submitted" : "closed");
        }
        // Compare-and-set on the section's version, so two requests can't both win.
        const previous = await tx.feedback.findUnique({
          where: { judgeId_contestantId_eventId: { ...ids, eventId: event.id } },
          select: { comment: true },
        });
        const claimed = await tx.feedback.updateMany({
          where: {
            ...ids,
            eventId: event.id,
            OR: [{ clientUpdatedAt: null }, { clientUpdatedAt: { lt: version } }],
          },
          data: { comment, clientUpdatedAt: version },
        });
        if (claimed.count === 0) {
          if (previous) throw new Stale();
          await tx.feedback.create({ data: { ...ids, eventId: event.id, comment, clientUpdatedAt: version } });
        }
        const [oldScores, oldTicks] = await Promise.all([
          tx.score.findMany({ where: { ...ids, criterionId: { in: criterionIds } }, select: { criterionId: true, value: true } }),
          tx.checklistTick.findMany({ where: { ...ids, checklistItemId: { in: itemIds } }, select: { checklistItemId: true } }),
        ]);
        for (const { criterionId, value } of scores) {
          await tx.score.upsert({
            where: { judgeId_contestantId_criterionId: { ...ids, criterionId } },
            create: { ...ids, criterionId, value },
            update: { value },
          });
        }
        if (cleared.length) await tx.score.deleteMany({ where: { ...ids, criterionId: { in: cleared } } });
        // Ticks are replaced as a set for this category.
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
        const changes = sectionChanges(
          event,
          {
            scores: new Map(oldScores.map((s) => [s.criterionId, s.value])),
            ticks: oldTicks.map((t) => t.checklistItemId),
            comment: previous?.comment ?? "",
          },
          { scores: new Map(scores.map((s) => [s.criterionId, s.value])), cleared, ticks, comment },
        );
        for (const change of changes) {
          await audit(tx, pageant.id, actor, {
            action: change.action,
            judgeId: judge.id,
            contestantId: contestant.id,
            eventId: event.id,
            subject: `${contestantLabel(contestant)} · ${event.name}${change.label}`,
            before: change.before,
            after: change.after,
          });
        }
      });
      results.push({ key, outcome: "saved" });
    } catch (error) {
      if (error instanceof SheetLocked) throw error;
      // P2002: another request created this section first; treat it like any newer copy.
      if (!(error instanceof Stale) && error?.code !== "P2002") throw error;
      const server = (await loadSections(judge.id, pageant.id, { contestantId: contestant.id, eventId: event.id })).get(key);
      if (server?.version === version.getTime()) {
        // The same copy was saved before (its reply was lost), so nothing changed.
        results.push({ key, outcome: "saved", unchanged: true });
      } else {
        results.push({ key, outcome: "stale", server: server ?? { scores: {}, ticks: [], comment: "", version: 0 } });
      }
    }
  }

  await db.judge.updateMany({ where: { id: judge.id, submittedAt: null }, data: { lastSyncedAt: new Date(now) } });
  return { results, roster: rosterVersion(categories, contestants, judge) };
}

/**
 * Where each judge stands, from what the server has: [{ judge, done, total, submitted, needsReopen }].
 * - `total` 0: nothing on their sheet, so they don't hold up closing judging.
 * - `submitted`: they submitted and everything currently on their sheet is scored.
 * - `needsReopen`: they submitted, but work was added to their sheet afterwards (a walk-in, a new
 *   criterion, a contestant moved into their division), so they must be reopened to finish it.
 */
export async function loadJudgeStatuses(pageantId) {
  const [judges, events, { contestants }] = await Promise.all([
    loadJudges(pageantId),
    loadCategories(pageantId),
    loadRoster(pageantId),
  ]);
  const sectionsByJudge = await Promise.all(judges.map((j) => loadSections(j.id, pageantId)));
  return judges.map((judge, i) => {
    const { done, total } = judgeProgress(judge, events, contestants, sectionsByJudge[i]);
    const complete = done >= total;
    return {
      judge,
      done,
      total,
      submitted: Boolean(judge.submittedAt) && complete,
      needsReopen: Boolean(judge.submittedAt) && !complete,
      waiting: total > 0 && !(judge.submittedAt && complete),
    };
  });
}
