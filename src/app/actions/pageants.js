"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAccountUser } from "@/lib/auth";
import { requireDirector } from "@/lib/access";
import { parseDateInput } from "@/lib/age";
import { deletePhoto } from "@/lib/photos";
import { AUDIT_REASON_MAX, audit } from "@/lib/audit";
import { PAGEANT_STATUSES, STATUS_INFO } from "@/lib/constants";
import { DEFAULT_SCALE } from "@/lib/scales";
import { setupChecks } from "@/lib/setup-checks";
import { loadCategories, loadJudgeStatuses } from "@/lib/sheet-store";
import { isTemplateKey, templatePlan } from "@/lib/templates";
import { checkbox, optionalText, parseForm, text } from "@/lib/validation";
import { MAX_WAIVER_LENGTH, WAIVER, normalizeText } from "@/lib/consent";
import { countAgreedToOtherWording, describeWaiver } from "@/lib/consent-display";

const pageantSchema = z.object({
  name: text("Pageant name", 120),
  description: optionalText(2000),
  location: optionalText(200),
  requirePhoto: checkbox,
  // Optional registration waiver (ROADMAP item 12). Line endings and outer spaces are normalized so
  // the same wording always has the same hash.
  waiverText: z
    .string()
    .optional()
    .default("")
    .transform(normalizeText)
    .refine((v) => v.length <= MAX_WAIVER_LENGTH, `The waiver must be at most ${MAX_WAIVER_LENGTH.toLocaleString("en-US")} characters`),
  eventDate: z
    .string()
    .optional()
    .default("")
    .transform((v, ctx) => {
      if (!v) return null;
      const d = parseDateInput(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Enter a valid event date" });
        return z.NEVER;
      }
      return d;
    }),
});

const newPageantSchema = pageantSchema.extend({
  template: z
    .string({ error: "Choose a template" })
    .refine(isTemplateKey, "Choose a template"),
});

export async function createPageant(_prev, formData) {
  const user = await requireAccountUser();
  const { data, error } = parseForm(newPageantSchema, formData);
  if (error) return { error };

  const { template, ...details } = data;
  const plan = templatePlan(template, DEFAULT_SCALE);

  // Everything the template sets up is created together, so a failure never leaves half a pageant.
  const pageant = await db.$transaction(async (tx) => {
    const created = await tx.pageant.create({
      data: {
        ...details,
        template,
        defaultScaleMin: plan.defaultScale.min,
        defaultScaleMax: plan.defaultScale.max,
        defaultScaleStep: plan.defaultScale.step,
        directorId: user.id,
        ageGroups: { create: plan.ageGroups },
        questions: { create: plan.questions },
        // General quick comments (eventId null), offered in every category.
        quickComments: { create: plan.generalQuickComments },
      },
    });
    for (const event of plan.events) {
      await tx.event.create({
        data: {
          pageantId: created.id,
          name: event.name,
          kind: event.kind,
          weight: event.weight,
          allAgeGroups: event.allAgeGroups,
          sortOrder: event.sortOrder,
          criteria: { create: event.criteria },
          checklist: { create: event.checklist },
          // This category's canned comments.
          quickComments: { create: event.quickComments.map((c) => ({ ...c, pageantId: created.id })) },
        },
      });
    }
    return created;
  });
  redirect(`/manage/${pageant.id}`);
}

export async function updatePageant(pageantId, _prev, formData) {
  const { user } = await requireDirector(pageantId);
  const { data, error } = parseForm(pageantSchema, formData);
  if (error) return { error };

  const askedAgain = await db.$transaction(async (tx) => {
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { waiverText: true } });
    await tx.pageant.update({ where: { id: pageantId }, data });
    const before = normalizeText(current?.waiverText);
    if (before === data.waiverText) return 0;
    // The change log keeps sizes, not the wording itself; each agreement keeps its own copy.
    await audit(tx, pageantId, user, {
      action: "WAIVER_CHANGED",
      subject: "Registration waiver",
      before: describeWaiver(before),
      after: describeWaiver(data.waiverText, { changed: Boolean(before) }),
    });
    const agreements = await tx.consent.findMany({
      where: { kind: WAIVER, contestant: { pageantId } },
      select: { id: true, contestantId: true, kind: true, granted: true, textHash: true, createdAt: true },
    });
    return countAgreedToOtherWording(agreements, data.waiverText);
  });

  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/compete/${pageantId}`, "layout");
  if (askedAgain > 0) {
    const who = askedAgain === 1 ? "1 contestant" : `${askedAgain} contestants`;
    return {
      ok: true,
      message: `Details saved. ${who} agreed to the earlier wording; they'll be asked to agree again the next time their registration is edited.`,
    };
  }
  return { ok: true, message: "Details saved." };
}

/** Up to two setup problems in one sentence, for an error message. */
function describeErrors(errors) {
  const shown = errors.slice(0, 2).join(" ");
  const more = errors.length - 2;
  return more > 0 ? `${shown} (and ${more} more; see the Overview tab)` : shown;
}

const STALE = "Someone else changed this pageant while you were working. Reload the page and try again.";

const closeAnywaySchema = z.object({
  closeAnyway: checkbox,
  reason: optionalText(AUDIT_REASON_MAX),
});

export async function setStatus(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const status = formData.get("status");
  if (!PAGEANT_STATUSES.includes(status)) return { error: "Unknown status." };
  if (status === pageant.status) return { ok: true };

  const from = PAGEANT_STATUSES.indexOf(pageant.status);
  const to = PAGEANT_STATUSES.indexOf(status);
  // Steps are taken one at a time, like the buttons on the Overview tab.
  if (Math.abs(to - from) !== 1) return { error: "Move the pageant one step at a time." };

  if (to > from) {
    const divisions = await db.ageGroup.count({ where: { pageantId } });
    if (divisions === 0) return { error: "Add at least one division before opening registration." };
  }
  if (status === "JUDGING" || status === "COMPLETE") {
    const [events, divisions] = await Promise.all([
      loadCategories(pageantId),
      db.ageGroup.findMany({ where: { pageantId }, select: { id: true, name: true } }),
    ]);
    const { errors } = setupChecks({ events, divisions });
    if (errors.length) {
      const verb = status === "JUDGING" ? "start judging" : "mark the pageant complete";
      return { error: `Fix the setup before you ${verb}: ${describeErrors(errors)}` };
    }
  }

  // Closing judging: every judge should have submitted. The director can close anyway with a reason.
  let notSubmitted = [];
  let closeReason = "";
  let requiredIds = [];
  if (status === "COMPLETE") {
    // Judges with nothing on their sheet don't hold things up. A judge who submitted before more work
    // was added to their sheet (a walk-in, a new score) counts as not submitted.
    const statuses = await loadJudgeStatuses(pageantId);
    requiredIds = statuses.filter((s) => s.total > 0).map((s) => s.judge.id);
    notSubmitted = statuses
      .filter((s) => s.waiting)
      .map((s) => `${s.judge.name || "Unnamed judge"}${s.needsReopen ? " (new scores added after they submitted)" : ""}`);
    if (notSubmitted.length) {
      const { data, error } = parseForm(closeAnywaySchema, formData);
      if (error) return { error: `Reason: ${error}` };
      if (!data.closeAnyway) {
        return {
          error: `Not every judge has submitted yet (waiting on ${notSubmitted.join(", ")}). Wait for them, or tick “Close judging anyway” and give a reason.`,
        };
      }
      if (!data.reason) return { error: "Give a reason for closing judging before every judge has submitted." };
      closeReason = data.reason;
    }
  }

  const leavingComplete = pageant.status === "COMPLETE";
  const notes = [];
  if (leavingComplete && pageant.signedOffAt) notes.push(`sign-off by ${pageant.signedOffName || "the director"} cleared`);
  if (leavingComplete && pageant.resultsPublished) notes.push("results hidden from contestants");
  const afterLabel = STATUS_INFO[status].label + (notes.length ? ` (${notes.join(", ")})` : "");

  const changed = await db.$transaction(async (tx) => {
    // A judge may have been reopened since we checked; then they need to submit again (or a reason).
    if (status === "COMPLETE" && !closeReason) {
      const reopened = await tx.judge.count({ where: { pageantId, id: { in: requiredIds }, submittedAt: null } });
      if (reopened > 0) return false;
    }
    // Only move on if nobody changed the status in the meantime (two tabs, two directors' devices).
    const { count } = await tx.pageant.updateMany({
      where: { id: pageantId, status: pageant.status },
      data: {
        status,
        // Leaving COMPLETE unpublishes results and clears the sign-off: they'd need checking again.
        ...(status !== "COMPLETE" && {
          resultsPublished: false,
          signedOffAt: null,
          signedOffById: null,
          signedOffName: "",
        }),
      },
    });
    if (count === 0) return false;
    await audit(tx, pageantId, user, {
      action: "STATUS_CHANGED",
      subject: "Pageant status",
      before: STATUS_INFO[pageant.status].label,
      after: afterLabel,
    });
    if (closeReason) {
      await audit(tx, pageantId, user, {
        action: "CLOSED_WITHOUT_ALL_SUBMITTED",
        subject: "Judging",
        before: `Not submitted: ${notSubmitted.join(", ")}`,
        after: "Judging closed",
        reason: closeReason,
      });
    }
    return true;
  });
  if (!changed) return { error: STALE };

  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/judge/${pageantId}`, "layout");
  revalidatePath(`/compete/${pageantId}`, "layout");
  return { ok: true };
}

const signOffSchema = z.object({
  name: text("Your full name", 100),
  confirm: checkbox,
});

/** The director's final sign-off: they've checked the results. Needed before publishing. */
export async function signOffResults(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  if (pageant.status !== "COMPLETE") return { error: "Mark the pageant complete before signing off the results." };
  if (pageant.signedOffAt) return { error: `These results were already signed off by ${pageant.signedOffName}.` };

  const { data, error } = parseForm(signOffSchema, formData);
  if (error) return { error };
  if (!data.confirm) return { error: "Tick “I've checked these results” to sign off." };

  const signed = await db.$transaction(async (tx) => {
    const { count } = await tx.pageant.updateMany({
      where: { id: pageantId, status: "COMPLETE", signedOffAt: null },
      data: { signedOffAt: new Date(), signedOffById: user.id, signedOffName: data.name },
    });
    if (count === 0) return false;
    await audit(tx, pageantId, user, {
      action: "RESULTS_SIGNED_OFF",
      subject: "Results",
      before: "Not signed off",
      after: `Signed off by ${data.name}`,
    });
    return true;
  });
  if (!signed) return { error: STALE };

  revalidatePath(`/manage/${pageantId}`, "layout");
  return { ok: true, message: "Results signed off." };
}

export async function setResultsPublished(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const publish = formData.get("publish") === "true";
  if (publish && pageant.status !== "COMPLETE") {
    return { error: "Mark the pageant complete before publishing results." };
  }
  if (publish && !pageant.signedOffAt) {
    return { error: "Sign off the results on the Overview tab before publishing them." };
  }
  if (publish === pageant.resultsPublished) return { ok: true };

  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.pageant.updateMany({
      where: {
        id: pageantId,
        resultsPublished: pageant.resultsPublished,
        ...(publish && { status: "COMPLETE", signedOffAt: { not: null } }),
      },
      data: { resultsPublished: publish },
    });
    if (count === 0) return false;
    await audit(tx, pageantId, user, {
      action: publish ? "RESULTS_PUBLISHED" : "RESULTS_UNPUBLISHED",
      subject: "Results",
      before: publish ? "Hidden from contestants" : "Visible to contestants",
      after: publish ? "Visible to contestants" : "Hidden from contestants",
    });
    return true;
  });
  if (!changed) return { error: STALE };

  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/compete/${pageantId}`, "layout");
  return { ok: true };
}

export async function deletePageant(pageantId) {
  await requireDirector(pageantId);
  const photos = await db.contestant.findMany({
    where: { pageantId, photoKey: { not: null } },
    select: { photoKey: true },
  });
  await db.$transaction(async (tx) => {
    // PIN-only judge accounts exist only for this pageant: sign their tablets out and remove them.
    const pinJudges = await tx.judge.findMany({ where: { pageantId, user: { email: null } }, select: { userId: true } });
    const ids = pinJudges.map((j) => j.userId);
    await tx.pageant.delete({ where: { id: pageantId } });
    if (ids.length) {
      await tx.session.deleteMany({ where: { userId: { in: ids } } });
      await tx.user.deleteMany({
        where: {
          id: { in: ids },
          email: null,
          judgeIn: { none: {} },
          contestantIn: { none: {} },
          directing: { none: {} },
          tabulating: { none: {} },
        },
      });
    }
  });
  await Promise.all(photos.map((p) => deletePhoto(p.photoKey)));
  redirect("/dashboard");
}
