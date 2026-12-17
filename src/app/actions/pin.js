"use server";

// Judge sign-in with an event code and a PIN (ROADMAP item 6).
//
// Director actions turn PIN sign-in on or off, change the event code, add PIN judges, reset PINs
// and lift lockouts. Public actions let a judge find their event and sign in on a tablet.
// A PIN is only ever returned once, to the director, in the response of the action that made it.
// Only its bcrypt hash is stored, and it is never logged or put in the change log.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import {
  burnPasswordCheck,
  destroySession,
  newSession,
  setSessionCookie,
  hashPassword,
  PIN_SESSION_TTL_DAYS,
  verifyPassword,
} from "@/lib/auth";
import { audit, resultsLocked } from "@/lib/audit";
import {
  formatEventCode,
  generateEventCode,
  generatePin,
  isPinFormat,
  LOCKOUT_WINDOW_MS,
  lockoutState,
  minutesUntil,
  normalizeEventCode,
} from "@/lib/pin";
import { parseForm, text } from "@/lib/validation";

const refresh = (pageantId) => revalidatePath(`/manage/${pageantId}`, "layout");
const actorOf = (user) => ({ id: user.id, name: user.name });
// The event code is a sign-in secret, and tabulators can read the change log, so it's never logged.
const describeCode = (code) => (code ? "on" : "off");
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const CODE_ATTEMPTS = 5;

const isUniqueClash = (e) => e?.code === "P2002";

/**
 * Runs `work(tx, code)` in a transaction with a freshly generated event code, retrying with a new
 * code when it collides with another pageant's (the column is unique).
 */
async function withNewEventCode(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction((tx) => work(tx, generateEventCode()));
    } catch (e) {
      if (!isUniqueClash(e) || attempt >= CODE_ATTEMPTS) throw e;
    }
  }
}

// ---------- Director: event code ----------

export async function enablePinSignIn(pageantId, _prev, _formData) {
  const { user, pageant } = await requireDirector(pageantId);
  if (pageant.eventCode) return { ok: true, message: "PIN sign-in is already on." };
  await withNewEventCode(async (tx, code) => {
    const { count } = await tx.pageant.updateMany({ where: { id: pageantId, eventCode: null }, data: { eventCode: code } });
    if (!count) return;
    await audit(tx, pageantId, actorOf(user), {
      action: "PIN_SIGNIN_CHANGED",
      subject: "Event code",
      before: "off",
      after: describeCode(code),
    });
  });
  refresh(pageantId);
  return { ok: true, message: "PIN sign-in is on." };
}

export async function regenerateEventCode(pageantId, _prev, _formData) {
  const { user } = await requireDirector(pageantId);
  const result = await withNewEventCode(async (tx, code) => {
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { eventCode: true } });
    if (!current?.eventCode) return { error: "PIN sign-in is off. Turn it on first." };
    await tx.pageant.update({ where: { id: pageantId }, data: { eventCode: code } });
    await audit(tx, pageantId, actorOf(user), {
      action: "PIN_SIGNIN_CHANGED",
      subject: "Event code",
      before: "on (old code)",
      after: "on (new code)",
    });
    return {
      ok: true,
      message: `The new event code is ${formatEventCode(code)}. The old code no longer works; tablets already signed in stay signed in.`,
    };
  });
  refresh(pageantId);
  return result;
}

export async function disablePinSignIn(pageantId, _prev, _formData) {
  const { user } = await requireDirector(pageantId);
  await db.$transaction(async (tx) => {
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { eventCode: true } });
    if (!current?.eventCode) return;
    await tx.pageant.update({ where: { id: pageantId }, data: { eventCode: null } });
    await audit(tx, pageantId, actorOf(user), {
      action: "PIN_SIGNIN_CHANGED",
      subject: "Event code",
      before: describeCode(current.eventCode),
      after: "off",
    });
  });
  refresh(pageantId);
  return { ok: true, message: "PIN sign-in is off. Tablets already signed in stay signed in." };
}

// ---------- Director: PIN judges ----------

const addJudgeSchema = z.object({ name: text("Name", 100) });

export async function addPinJudge(pageantId, _prev, formData) {
  const { user, pageant } = await requireDirector(pageantId);
  const locked = resultsLocked(pageant);
  if (locked) return locked;
  const { data, error } = parseForm(addJudgeSchema, formData);
  if (error) return { error };

  const pin = generatePin();
  const pinHash = await hashPassword(pin);
  const result = await withNewEventCode(async (tx, code) => {
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { eventCode: true } });
    if (!current) throw new Error("Pageant disappeared");
    // Judges pick their name from a list at sign-in, so PIN judges' names must be distinct.
    const others = await tx.judge.findMany({
      where: { pageantId, user: { email: null } },
      select: { user: { select: { name: true } } },
    });
    const wanted = data.name.toLocaleLowerCase();
    if (others.some((j) => j.user.name.trim().toLocaleLowerCase() === wanted)) {
      return { error: `There's already a judge called ${data.name}. Add something to tell them apart, like a last initial.` };
    }
    const newUser = await tx.user.create({ data: { name: data.name } });
    const judge = await tx.judge.create({ data: { pageantId, userId: newUser.id, pinHash } });
    await audit(tx, pageantId, actorOf(user), {
      action: "JUDGE_ADDED",
      judgeId: judge.id,
      subject: data.name,
      before: "",
      after: "PIN sign-in",
    });
    // Adding a PIN judge only makes sense with PIN sign-in on, so turn it on if it isn't.
    if (!current.eventCode) {
      await tx.pageant.update({ where: { id: pageantId }, data: { eventCode: code } });
      await audit(tx, pageantId, actorOf(user), {
        action: "PIN_SIGNIN_CHANGED",
        subject: "Event code",
        before: "off",
        after: describeCode(code),
      });
    }
    return { ok: true, pin, judgeName: data.name };
  });
  if (result.ok) {
    refresh(pageantId);
    revalidatePath(`/judge/${pageantId}`, "layout");
  }
  return result;
}

/** PIN-only judge of this pageant, or null. A PIN must never unlock an account with an email. */
function findPinJudge(client, pageantId, judgeId) {
  if (typeof judgeId !== "string" || !ID.test(judgeId)) return null;
  return client.judge.findFirst({
    where: { id: judgeId, pageantId, user: { email: null } },
    select: { id: true, userId: true, pinHash: true, pinFailuresResetAt: true, user: { select: { name: true } } },
  });
}

export async function resetJudgePin(pageantId, judgeId, _prev, _formData) {
  const { user } = await requireDirector(pageantId);
  const pin = generatePin();
  const pinHash = await hashPassword(pin);
  const result = await db.$transaction(async (tx) => {
    const judge = await findPinJudge(tx, pageantId, judgeId);
    if (!judge) return { error: "That judge doesn't sign in with a PIN, or is no longer on this pageant." };
    // A new transfer key too (made on the judge's next page load), so a key left on a shared or lost
    // tablet can no longer sign offline transfers for this judge (ROADMAP item 10).
    await tx.judge.update({ where: { id: judge.id }, data: { pinHash, pinFailuresResetAt: new Date(), transferKey: null } });
    // Sign out the judge's tablets: anyone holding the old PIN's session loses it.
    await tx.session.deleteMany({ where: { userId: judge.userId } });
    await audit(tx, pageantId, actorOf(user), {
      action: "JUDGE_PIN_SET",
      judgeId: judge.id,
      subject: judge.user.name,
      before: judge.pinHash ? "Had a PIN" : "No PIN",
      after: "New PIN; signed out of their tablets",
    });
    return { ok: true, pin, judgeName: judge.user.name };
  });
  if (result.ok) refresh(pageantId);
  return result;
}

const LOCK_CLEARED_TEXT = "Wrong PINs so far no longer count";

export async function clearPinLockout(pageantId, _prev, formData) {
  const { user } = await requireDirector(pageantId);
  const judgeId = formData?.get("judgeId");
  const now = new Date();
  const result = await db.$transaction(async (tx) => {
    if (judgeId) {
      const judge = await findPinJudge(tx, pageantId, judgeId);
      if (!judge) return { error: "That judge is no longer on this pageant." };
      await tx.judge.update({ where: { id: judge.id }, data: { pinFailuresResetAt: now } });
      await audit(tx, pageantId, actorOf(user), {
        action: "PIN_LOCKOUT_CLEARED",
        judgeId: judge.id,
        subject: judge.user.name,
        after: LOCK_CLEARED_TEXT,
      });
      return { ok: true, message: `${judge.user.name} can sign in again.` };
    }
    await tx.pageant.update({ where: { id: pageantId }, data: { pinFailuresResetAt: now } });
    await audit(tx, pageantId, actorOf(user), {
      action: "PIN_LOCKOUT_CLEARED",
      subject: "All judges",
      after: LOCK_CLEARED_TEXT,
    });
    return { ok: true, message: "PIN sign-in is unlocked." };
  });
  if (result.ok) refresh(pageantId);
  return result;
}

// ---------- Public: finding an event and signing in ----------

const NOT_FOUND = "We couldn't find that event code. Check it with your director.";
const MISMATCH = "That name and PIN don't match.";

/** An open pageant with PIN sign-in on, by its (normalized) event code. */
function findOpenPageant(code) {
  if (!code) return null;
  return db.pageant.findFirst({
    where: { eventCode: code, status: { not: "COMPLETE" } },
    select: { id: true, name: true, eventCode: true, pinFailuresResetAt: true },
  });
}

export async function findEvent(_prev, formData) {
  const raw = formData?.get("code");
  const code = normalizeEventCode(typeof raw === "string" ? raw.slice(0, 50) : null);
  const pageant = await findOpenPageant(code);
  if (!pageant) return { error: NOT_FOUND };
  redirect(`/join/${pageant.eventCode}`);
}


const resetsOf = (pageant, judge, now) => ({
  judgeResetAt: judge?.pinFailuresResetAt ?? null,
  pageantResetAt: pageant.pinFailuresResetAt,
  now,
});

const failureRows = (pageantId, now) =>
  db.pinAttempt.findMany({
    where: { pageantId, success: false, createdAt: { gt: new Date(now - LOCKOUT_WINDOW_MS) } },
    select: { id: true, judgeId: true, createdAt: true },
  });

const failuresFrom = (rows, judgeId, exceptId = null) => {
  const counted = rows.filter((r) => r.id !== exceptId);
  return {
    pageantFailures: counted.map((r) => r.createdAt),
    judgeFailures: judgeId ? counted.filter((r) => r.judgeId === judgeId).map((r) => r.createdAt) : [],
  };
};

/**
 * Reserves an attempt before the PIN is checked. Writing the attempt (as a failure) and reading the
 * recent failures happen in one batched transaction, so concurrent requests are counted one after
 * another: each sees every attempt reserved before it, and at most the allowed number ever reach the
 * PIN check. A batched (not interactive) transaction never waits on JavaScript, so a busy server
 * can't hold the database lock open. Returns { attempt } or { locked, now }.
 */
async function reserveAttempt(pageant, judge) {
  const [attempt, rows] = await db.$transaction([
    db.pinAttempt.create({ data: { pageantId: pageant.id, judgeId: judge?.id ?? null, success: false } }),
    failureRows(pageant.id, Date.now()),
  ]);
  // Read the clock after the batch: attempts other requests reserved just before ours carry later
  // timestamps than our start time, and lockoutState ignores anything "in the future".
  const now = Date.now();
  const state = lockoutState({ ...failuresFrom(rows, judge?.id, attempt.id), ...resetsOf(pageant, judge, now) });
  if (state.locked) {
    // Already locked: this request doesn't get a guess, and doesn't extend the lock.
    await db.pinAttempt.deleteMany({ where: { id: attempt.id } });
    return { locked: state, now };
  }
  return { attempt };
}

function lockedMessage(state, now) {
  const minutes = minutesUntil(state.until, now);
  return `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}, or ask your director to unlock sign-in.`;
}

/**
 * After a reserved attempt turned out wrong (it stays recorded as a failure): if it is the failure
 * that locks sign-in, write PIN_LOCKOUT to the change log (once per lock).
 */
async function noteFailure(pageant, judge, attempt) {
  const rows = await failureRows(pageant.id, Date.now());
  const now = Date.now();
  const resets = resetsOf(pageant, judge, now);
  const after = lockoutState({ ...failuresFrom(rows, judge?.id), ...resets });
  if (!after.locked) return;
  const before = lockoutState({ ...failuresFrom(rows, judge?.id, attempt.id), ...resets });
  if (before.locked) return;
  // Two failures landing at the same instant could both log the lock; that's harmless.
  await audit(db, pageant.id, null, {
    action: "PIN_LOCKOUT",
    judgeId: after.scope === "judge" ? judge.id : null,
    subject: after.scope === "judge" ? judge.user.name : "All judges",
    after: `Locked for ${minutesUntil(after.until, now)} minutes`,
  }).catch(() => {}); // the judge may have been removed meanwhile
}

const signInSchema = z.object({
  judgeId: z.string().max(100).optional().default(""),
  pin: z.string().max(100).optional().default(""),
});

export async function pinSignIn(code, _prev, formData) {
  const parsed = parseForm(signInSchema, formData);
  const pin = parsed.data?.pin.trim() ?? "";
  const judgeId = parsed.data?.judgeId ?? "";

  const pageant = await findOpenPageant(normalizeEventCode(code));
  if (!pageant) {
    await burnPasswordCheck(pin);
    return { error: MISMATCH };
  }
  if (!judgeId) return { error: "Choose your name first." };

  const judge = ID.test(judgeId)
    ? await db.judge.findFirst({
        where: { id: judgeId, pageantId: pageant.id, pinHash: { not: null }, user: { email: null } },
        select: { id: true, userId: true, pinHash: true, pinFailuresResetAt: true, user: { select: { name: true } } },
      })
    : null;

  // Count this attempt before checking the PIN; while locked, the PIN isn't checked at all.
  const reserved = await reserveAttempt(pageant, judge);
  if (reserved.locked) return { error: lockedMessage(reserved.locked, reserved.now) };
  const { attempt } = reserved;

  // bcrypt runs on every path so the response time doesn't reveal whether the judge exists.
  const valid = judge && isPinFormat(pin) ? await verifyPassword(pin, judge.pinHash) : (await burnPasswordCheck(pin), false);
  if (!valid) {
    await noteFailure(pageant, judge, attempt);
    return { error: MISMATCH };
  }

  // The director may have reset the PIN, removed the judge or turned sign-in off while bcrypt ran.
  // Mark the attempt a success and create the session only if the PIN we checked is still current.
  // The director may have reset the PIN, removed the judge or changed the code while bcrypt ran.
  // Create the session and re-read the judge in one batched transaction; if the PIN we checked is no
  // longer current, take the session back. A reset committed after this batch deletes the session
  // itself, so either way a stale PIN never leaves a session behind.
  let session = newSession(judge.userId, { ttlDays: PIN_SESSION_TTL_DAYS });
  try {
    const [, fresh] = await db.$transaction([
      db.session.create({ data: session.data }),
      db.judge.findFirst({
        where: { id: judge.id, pageantId: pageant.id, user: { email: null }, pageant: { eventCode: pageant.eventCode } },
        select: { pinHash: true },
      }),
      db.pinAttempt.updateMany({ where: { id: attempt.id }, data: { success: true } }),
    ]);
    if (!fresh || fresh.pinHash !== judge.pinHash) {
      await db.session.deleteMany({ where: { tokenHash: session.data.tokenHash } });
      await db.pinAttempt.updateMany({ where: { id: attempt.id }, data: { success: false } });
      session = null;
    }
  } catch {
    session = null; // the judge's account was deleted meanwhile
  }
  if (!session) return { error: MISMATCH };
  // A shared tablet may still be signed in as someone else.
  await destroySession();
  await setSessionCookie(session);
  redirect(`/judge/${pageant.id}`);
}
