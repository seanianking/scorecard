import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { requireUser } from "./auth";

// Every helper here returns 404 rather than 403 so we don't reveal which pageants exist.

export async function requireDirector(pageantId) {
  const user = await requireUser();
  const pageant = await db.pageant.findUnique({ where: { id: pageantId } });
  if (!pageant || pageant.directorId !== user.id) notFound();
  return { user, pageant };
}

export async function requireJudge(pageantId) {
  const user = await requireUser();
  const judge = await db.judge.findUnique({
    where: { pageantId_userId: { pageantId, userId: user.id } },
    include: { pageant: true },
  });
  if (!judge) notFound();
  return { user, judge, pageant: judge.pageant };
}

/**
 * The account holder for a pageant (ROADMAP items 8 and 12): a parent or guardian, or an adult
 * contestant, holding one or more contestants in it. Returns { user, pageant, contestants } with the
 * contestants in the order they were added.
 */
export async function requireHolder(pageantId) {
  const user = await requireUser();
  const contestants = await db.contestant.findMany({
    where: { pageantId, userId: user.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (!contestants.length) notFound();
  const pageant = await db.pageant.findUnique({ where: { id: pageantId } });
  if (!pageant) notFound();
  return { user, pageant, contestants };
}

/** One contestant the signed-in account holds in this pageant. Returns { user, pageant, contestant }. */
export async function requireHeldContestant(pageantId, contestantId) {
  const user = await requireUser();
  const contestant =
    typeof contestantId === "string" && contestantId
      ? await db.contestant.findFirst({
          where: { id: contestantId, pageantId, userId: user.id },
          include: { pageant: true },
        })
      : null;
  if (!contestant) notFound();
  const { pageant, ...rest } = contestant;
  return { user, pageant, contestant: rest };
}

/**
 * Director or tabulator (ROADMAP item 6). Tabulators get read-only access to Scoring, Results,
 * Print & export and the Change log; every action that changes anything still uses requireDirector,
 * except importing a judge's signed offline transfer (importTransfer, ROADMAP item 10).
 * Returns { user, pageant, role: "DIRECTOR" | "TABULATOR" }.
 */
export async function requireStaff(pageantId) {
  const user = await requireUser();
  const pageant = await db.pageant.findUnique({ where: { id: pageantId } });
  if (!pageant) notFound();
  if (pageant.directorId === user.id) return { user, pageant, role: "DIRECTOR" };
  const tabulator = await db.tabulator.findUnique({
    where: { pageantId_userId: { pageantId, userId: user.id } },
    select: { id: true },
  });
  if (!tabulator) notFound();
  return { user, pageant, role: "TABULATOR" };
}
