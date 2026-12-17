// Judge sign-in with an event code and a PIN (ROADMAP item 6). Pure, so the rules are unit tested.
//
// - The director turns PIN sign-in on for a pageant, which gives it an event code (6 characters
//   with no look-alikes such as 0/O or 1/I/L). Judges type it at /join.
// - A PIN judge is a judge whose account has no email or password. The director sees their 6-digit
//   PIN once, when it's created or reset; only a bcrypt hash is stored.
// - Guessing is limited: 5 wrong PINs for one judge in 15 minutes locks that judge, and 30 wrong PINs
//   across the pageant in 15 minutes locks PIN sign-in for the whole pageant. The director can lift
//   either lock (and change the event code) from the Contestants & judges tab. Tablets already
//   signed in stay signed in.

export const EVENT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const EVENT_CODE_LENGTH = 6;
export const PIN_LENGTH = 6;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const JUDGE_MAX_FAILURES = 5;
export const PAGEANT_MAX_FAILURES = 30;

/** Uniform random integer in [0, max) from the platform's secure random source. */
function secureRandomInt(max) {
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

export function generateEventCode(randomInt = secureRandomInt) {
  let code = "";
  for (let i = 0; i < EVENT_CODE_LENGTH; i++) code += EVENT_CODE_ALPHABET[randomInt(EVENT_CODE_ALPHABET.length)];
  return code;
}

export function generatePin(randomInt = secureRandomInt) {
  let pin = "";
  for (let i = 0; i < PIN_LENGTH; i++) pin += String(randomInt(10));
  return pin;
}

/** What the judge typed -> the stored form ("k7m-pq2 " -> "K7MPQ2"), or null if it can't be a code. */
export function normalizeEventCode(input) {
  if (typeof input !== "string") return null;
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== EVENT_CODE_LENGTH) return null;
  for (const ch of code) if (!EVENT_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** "K7MPQ2" -> "K7M-PQ2" for reading aloud and printing. */
export function formatEventCode(code) {
  return code ? `${code.slice(0, 3)}-${code.slice(3)}` : "";
}

export function isPinFormat(pin) {
  return typeof pin === "string" && new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Only failures after the last reset and inside the window count. */
export function countingFailures(failureTimes, resetAt, now) {
  const from = Math.max(now - LOCKOUT_WINDOW_MS, resetAt ? new Date(resetAt).getTime() : -Infinity);
  return failureTimes.map((t) => new Date(t).getTime()).filter((t) => t > from && t <= now).sort((a, b) => a - b);
}

function lockUntil(failures, max) {
  if (failures.length < max) return null;
  // The lock lifts when enough of the counted failures have aged out of the window.
  return new Date(failures[failures.length - max] + LOCKOUT_WINDOW_MS);
}

/**
 * Whether a sign-in may be tried now.
 * judgeFailures / pageantFailures: times of failed attempts (any order) for that judge / the pageant.
 * Returns { locked: false } or { locked: true, scope: "pageant" | "judge", until: Date }.
 */
export function lockoutState({ judgeFailures = [], judgeResetAt = null, pageantFailures = [], pageantResetAt = null, now = Date.now() }) {
  const pageantUntil = lockUntil(countingFailures(pageantFailures, pageantResetAt, now), PAGEANT_MAX_FAILURES);
  if (pageantUntil) return { locked: true, scope: "pageant", until: pageantUntil };
  const judgeUntil = lockUntil(countingFailures(judgeFailures, judgeResetAt, now), JUDGE_MAX_FAILURES);
  if (judgeUntil) return { locked: true, scope: "judge", until: judgeUntil };
  return { locked: false };
}

/** Minutes (rounded up, at least 1) until `until`, for "try again in 12 minutes". */
export function minutesUntil(until, now = Date.now()) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - now) / 60000));
}
