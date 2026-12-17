// Judge lock mode (ROADMAP item 9): keeps a judge's tablet on the judging screens until a PIN is
// entered. It guards against stray taps and swipes; it is not a security boundary (iPad Guided Access
// is the real lock). Pure helpers, shared by the tablet UI and the tests.
//
// The tablet stores { salt, pinHash, lockedAt, failures, blockedUntil } under lockStorageKey(), never
// the PIN itself. It unlocks with the judge's lock PIN or with the director's tablet unlock code, which
// reaches the tablet only as unlockCodeHash(code, pageantId).

import { equalHex, toHex } from "./sha256.js";
import { lockPinHash, unlockCodeHash } from "./transfer.js";

export const LOCK_PIN_MIN = 4;
export const LOCK_PIN_MAX = 6;
export const LOCK_MAX_TRIES = 5;
export const LOCK_COOLDOWN_MS = 30_000;

export const lockStorageKey = (userId, judgeId) => `scorecard:lock:${userId}:${judgeId}`;

/** A lock PIN is 4 to 6 digits. */
export function isLockPin(pin) {
  return typeof pin === "string" && /^\d+$/.test(pin) && pin.length >= LOCK_PIN_MIN && pin.length <= LOCK_PIN_MAX;
}

/** 16 random bytes as hex. getRandomValues works on plain-HTTP pages too (unlike crypto.subtle). */
export function randomSalt(random = globalThis.crypto) {
  const bytes = new Uint8Array(16);
  if (random?.getRandomValues) random.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return toHex(bytes);
}

/** The record stored on the tablet when it's locked. */
export function createLockRecord(pin, { salt = randomSalt(), now = Date.now() } = {}) {
  if (!isLockPin(pin)) throw new Error("A lock PIN is 4 to 6 digits.");
  return { salt, pinHash: lockPinHash(pin, salt), lockedAt: now, failures: 0, blockedUntil: 0 };
}

/** Reads a stored record; anything malformed counts as "not locked". */
export function parseLockRecord(text) {
  if (typeof text !== "string" || !text) return null;
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value.salt !== "string" || typeof value.pinHash !== "string" || !/^[0-9a-f]{64}$/.test(value.pinHash)) {
    return null;
  }
  const num = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
  return {
    salt: value.salt,
    pinHash: value.pinHash,
    lockedAt: num(value.lockedAt),
    failures: Math.min(num(value.failures), LOCK_MAX_TRIES),
    blockedUntil: num(value.blockedUntil),
  };
}

/**
 * Checks what was typed on the unlock pad. Returns "pin" (the judge's lock PIN), "code" (the
 * director's tablet unlock code) or null.
 */
export function checkUnlock(input, record, { unlockHash = null, pageantId = "" } = {}) {
  const typed = String(input ?? "");
  if (!/^\d{1,12}$/.test(typed)) return null;
  if (record && equalHex(lockPinHash(typed, record.salt), record.pinHash)) return "pin";
  if (unlockHash && pageantId && equalHex(unlockCodeHash(typed, pageantId), String(unlockHash))) return "code";
  return null;
}

/** Milliseconds until entry is allowed again (0 = allowed now). */
export function blockedFor(record, now = Date.now()) {
  if (!record?.blockedUntil) return 0;
  return Math.max(0, record.blockedUntil - now);
}

/**
 * The record after a wrong try: counts it, and after LOCK_MAX_TRIES blocks entry for
 * LOCK_COOLDOWN_MS and starts counting again.
 */
export function recordFailure(record, now = Date.now()) {
  const failures = (record.failures ?? 0) + 1;
  if (failures >= LOCK_MAX_TRIES) return { ...record, failures: 0, blockedUntil: now + LOCK_COOLDOWN_MS };
  return { ...record, failures, blockedUntil: 0 };
}

/**
 * True when a link may be followed while the tablet is locked: this pageant's judging pages, a
 * contestant photo, or (in a new tab, from the "signed out" notice) the sign-in page.
 */
export function allowedWhileLocked(url, pageantId, origin, { newTab = false } = {}) {
  if (staysInJudging(url, pageantId, origin)) return true;
  let parsed;
  try {
    parsed = new URL(url, origin);
  } catch {
    return false;
  }
  if (parsed.origin !== new URL(origin).origin) return false;
  if (parsed.pathname.startsWith("/api/photos/")) return true;
  return newTab && parsed.pathname === "/login";
}

/** True when `url` stays inside this pageant's judging pages (same origin, /judge/<pageantId>...). */
export function staysInJudging(url, pageantId, origin) {
  let parsed;
  try {
    parsed = new URL(url, origin);
  } catch {
    return false;
  }
  if (parsed.origin !== new URL(origin).origin) return false;
  const base = `/judge/${pageantId}`;
  return parsed.pathname === base || parsed.pathname.startsWith(`${base}/`);
}
