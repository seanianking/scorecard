"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireDirector } from "@/lib/access";
import { parseDateInput } from "@/lib/age";
import { deletePhoto } from "@/lib/photos";
import { PAGEANT_STATUSES } from "@/lib/constants";
import { DEFAULT_SCALE } from "@/lib/scales";
import { setupChecks } from "@/lib/setup-checks";
import { loadCategories } from "@/lib/sheet-store";
import { isTemplateKey, templatePlan } from "@/lib/templates";
import { checkbox, optionalText, parseForm, text } from "@/lib/validation";

const pageantSchema = z.object({
  name: text("Pageant name", 120),
  description: optionalText(2000),
  location: optionalText(200),
  requirePhoto: checkbox,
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
  const user = await requireUser();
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
  await requireDirector(pageantId);
  const { data, error } = parseForm(pageantSchema, formData);
  if (error) return { error };

  await db.pageant.update({ where: { id: pageantId }, data });
  revalidatePath(`/manage/${pageantId}`, "layout");
  return { ok: true, message: "Details saved." };
}

/** Up to two setup problems in one sentence, for an error message. */
function describeErrors(errors) {
  const shown = errors.slice(0, 2).join(" ");
  const more = errors.length - 2;
  return more > 0 ? `${shown} (and ${more} more; see the Overview tab)` : shown;
}

export async function setStatus(pageantId, _prev, formData) {
  const { pageant } = await requireDirector(pageantId);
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

  await db.pageant.update({
    where: { id: pageantId },
    // Moving out of COMPLETE automatically unpublishes results.
    data: { status, ...(status !== "COMPLETE" && { resultsPublished: false }) },
  });
  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/judge/${pageantId}`, "layout");
  revalidatePath(`/compete/${pageantId}`, "layout");
  return { ok: true };
}

export async function setResultsPublished(pageantId, _prev, formData) {
  const { pageant } = await requireDirector(pageantId);
  const publish = formData.get("publish") === "true";
  if (publish && pageant.status !== "COMPLETE") {
    return { error: "Mark the pageant complete before publishing results." };
  }
  await db.pageant.update({ where: { id: pageantId }, data: { resultsPublished: publish } });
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
  await db.pageant.delete({ where: { id: pageantId } });
  await Promise.all(photos.map((p) => deletePhoto(p.photoKey)));
  redirect("/dashboard");
}
