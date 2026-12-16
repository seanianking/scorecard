"use server";

// Judges submitting their finished score sheet, and the director reopening one (ROADMAP item 4).
// A submitted judge's tablet can't send changes (the sync route answers 409 "submitted") until the
// director reopens them.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireDirector, requireJudge } from "@/lib/access";
import { judgeProgress, missingScores } from "@/lib/assignments";
import { AUDIT_REASON_MAX, audit } from "@/lib/audit";
import { loadCategories, loadJudge, loadRoster, loadSections } from "@/lib/sheet-store";
import { parseForm, text } from "@/lib/validation";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function revalidate(pageantId) {
  revalidatePath(`/judge/${pageantId}`, "layout");
  revalidatePath(`/manage/${pageantId}`, "layout");
}

class Refused extends Error {}

export async function submitScores(pageantId, _prev, _formData) {
  const { user, judge: judgeRow, pageant } = await requireJudge(pageantId);
  if (pageant.status !== "JUDGING") return { error: "Scores can only be submitted while judging is open." };
  if (judgeRow.submittedAt) return { error: "You've already submitted your scores." };

  // Checked against what the server has, not what this tablet shows.
  const [judge, events, { contestants }, sections] = await Promise.all([
    loadJudge(judgeRow.id),
    loadCategories(pageantId),
    loadRoster(pageantId),
    loadSections(judgeRow.id, pageantId),
  ]);
  if (!judge) return { error: "We couldn't find your judge record. Please reload the page." };

  const missing = missingScores(judge, events, contestants, sections);
  if (missing.length) {
    return {
      error: `${plural(missing.length, "section")} still ${missing.length === 1 ? "needs" : "need"} scores. If you've just entered them, wait until this tablet shows "All changes saved", then reload and try again.`,
    };
  }
  const { done: entered, total } = judgeProgress(judge, events, contestants, sections);
  if (total === 0) return { error: "There's nothing on your sheet to score yet, so there's nothing to submit." };

  try {
    await db.$transaction(async (tx) => {
      // Guarded so two taps (or two tablets) can't submit twice, and judging can't have closed meanwhile.
      const { count } = await tx.judge.updateMany({
        where: { id: judge.id, pageantId, submittedAt: null, pageant: { status: "JUDGING" } },
        data: { submittedAt: new Date() },
      });
      if (count !== 1) throw new Refused();
      // The completeness check above used this assignment; if the director changed it in the
      // meantime, the check no longer holds.
      const [divisionLinks, categoryLinks, flags] = await Promise.all([
        tx.judgeAgeGroup.findMany({ where: { judgeId: judge.id }, select: { ageGroupId: true } }),
        tx.judgeEvent.findMany({ where: { judgeId: judge.id }, select: { eventId: true } }),
        tx.judge.findUnique({ where: { id: judge.id }, select: { allDivisions: true, allCategories: true } }),
      ]);
      const same =
        flags.allDivisions === judge.allDivisions &&
        flags.allCategories === judge.allCategories &&
        JSON.stringify(divisionLinks.map((l) => l.ageGroupId).sort()) === JSON.stringify(judge.ageGroupIds) &&
        JSON.stringify(categoryLinks.map((l) => l.eventId).sort()) === JSON.stringify(judge.eventIds);
      if (!same) throw new Refused();
      await audit(tx, pageantId, { id: user.id, name: user.name }, {
        action: "JUDGE_SUBMITTED",
        judgeId: judge.id,
        subject: judge.name || user.name,
        after: plural(entered, "score"),
      });
    });
  } catch (error) {
    if (error instanceof Refused) {
      return { error: "Your scores couldn't be submitted. They may already be submitted, or judging has closed. Please reload the page." };
    }
    throw error;
  }

  revalidate(pageantId);
  return { ok: true, message: "Your scores are submitted. Thank you!" };
}

const reopenSchema = z.object({
  reason: text("A reason", AUDIT_REASON_MAX),
});

export async function reopenJudge(pageantId, judgeId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  if (typeof judgeId !== "string" || !judgeId) return { error: "Judge not found." };
  const { data, error } = parseForm(reopenSchema, formData);
  if (error) return { error };
  if (pageant.status !== "JUDGING") return { error: "Scores can only be reopened while judging is open." };

  const judge = await db.judge.findFirst({
    where: { id: judgeId, pageantId },
    include: { user: { select: { name: true } } },
  });
  if (!judge) return { error: "Judge not found." };
  if (!judge.submittedAt) return { error: "This judge hasn't submitted their scores, so there's nothing to reopen." };

  try {
    await db.$transaction(async (tx) => {
      const { count } = await tx.judge.updateMany({
        where: { id: judge.id, pageantId, submittedAt: { not: null }, pageant: { status: "JUDGING" } },
        data: { submittedAt: null },
      });
      if (count !== 1) throw new Refused();
      await audit(tx, pageantId, { id: user.id, name: user.name }, {
        action: "JUDGE_REOPENED",
        judgeId: judge.id,
        subject: judge.user?.name ?? "Judge",
        before: "Submitted",
        after: "Reopened",
        reason: data.reason,
      });
    });
  } catch (error) {
    if (error instanceof Refused) return { error: "These scores were already reopened, or judging has closed. Please reload the page." };
    throw error;
  }

  revalidate(pageantId);
  return { ok: true, message: `${judge.user?.name ?? "The judge"} can change their scores again.` };
}
