import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "./constants";

const BCRYPT_COST = 12;

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// Used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);
export function burnPasswordCheck(password) {
  return bcrypt.compare(password, DUMMY_HASH);
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function generateToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

/** PIN sign-ins (judge tablets) get a shorter session than email accounts. */
export const PIN_SESSION_TTL_DAYS = 3;

export async function createSession(userId, { ttlDays = SESSION_TTL_DAYS } = {}) {
  const session = await createSessionRecord(db, userId, { ttlDays });
  await setSessionCookie(session);
}

/**
 * Inserts a session row using `client` (a transaction client, when the session must only exist if
 * the rest of the transaction commits). Returns { token, expiresAt } for setSessionCookie.
 */
export async function createSessionRecord(client, userId, { ttlDays = SESSION_TTL_DAYS } = {}) {
  const session = newSession(userId, { ttlDays });
  await client.session.create({ data: session.data });
  return session;
}

/**
 * A new session's row data plus its raw token, without writing it, for batched transactions:
 * `db.session.create({ data: session.data })`, then setSessionCookie(session).
 */
export function newSession(userId, { ttlDays = SESSION_TTL_DAYS } = {}) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  return { token, expiresAt, data: { tokenHash: hashToken(token), userId, expiresAt } };
}

export async function setSessionCookie({ token, expiresAt }) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

// Returns the signed-in user ({ id, email, name, pinOnly }) or null. Memoized per request.
// pinOnly: a judge who signed in with an event code and PIN (no email). Such a user may only judge
// their one pageant; use requireAccountUser for anything else (creating pageants, accepting invites).
export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return { ...session.user, pinOnly: session.user.email == null };
});

export async function requireUser(returnTo) {
  const user = await getCurrentUser();
  if (!user) {
    const next = returnTo ? `?next=${encodeURIComponent(returnTo)}` : "";
    redirect(`/login${next}`);
  }
  return user;
}

/**
 * A signed-in user with a full (email) account. PIN-only judges are sent to their judge page, so a
 * judge tablet can't create pageants, accept invites or register as a contestant.
 */
export async function requireAccountUser(returnTo) {
  const user = await requireUser(returnTo);
  if (user.pinOnly) {
    const judge = await db.judge.findFirst({ where: { userId: user.id }, select: { pageantId: true } });
    redirect(judge ? `/judge/${judge.pageantId}` : "/join");
  }
  return user;
}

// Only allow same-site relative redirects after login (prevents open redirects).
export function safeNextPath(next) {
  if (typeof next !== "string") return "/dashboard";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/dashboard";
  return next;
}
