import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_CODE_ALPHABET,
  JUDGE_MAX_FAILURES,
  LOCKOUT_WINDOW_MS,
  PAGEANT_MAX_FAILURES,
  formatEventCode,
  generateEventCode,
  generatePin,
  isPinFormat,
  lockoutState,
  minutesUntil,
  normalizeEventCode,
} from "../src/lib/pin.js";

test("event codes use the unambiguous alphabet", () => {
  for (const ch of "01OIL") assert.ok(!EVENT_CODE_ALPHABET.includes(ch));
  for (let i = 0; i < 200; i++) {
    const code = generateEventCode();
    assert.match(code, /^[A-Z2-9]{6}$/);
    assert.equal(normalizeEventCode(code), code);
  }
});

test("PINs are 6 digits and vary", () => {
  const pins = new Set(Array.from({ length: 200 }, () => generatePin()));
  for (const p of pins) assert.ok(isPinFormat(p));
  assert.ok(pins.size > 190);
  assert.equal(isPinFormat("12345"), false);
  assert.equal(isPinFormat("1234567"), false);
  assert.equal(isPinFormat("12a456"), false);
  assert.equal(isPinFormat(123456), false);
});

test("normalizeEventCode accepts friendly input and rejects the rest", () => {
  assert.equal(normalizeEventCode(" k7m-pq2 "), "K7MPQ2");
  assert.equal(normalizeEventCode("K7M PQ2"), "K7MPQ2");
  assert.equal(normalizeEventCode("K7MPQ"), null);
  assert.equal(normalizeEventCode("K7MPQ0"), null, "0 isn't in the alphabet");
  assert.equal(normalizeEventCode(null), null);
  assert.equal(normalizeEventCode("K7MPQ2'; --"), null);
  assert.equal(formatEventCode("K7MPQ2"), "K7M-PQ2");
});

const now = 1_000_000_000_000;
const ago = (ms) => new Date(now - ms);
const times = (n, spacing = 1000) => Array.from({ length: n }, (_, i) => ago((i + 1) * spacing));

test("a judge locks after 5 failures in 15 minutes, until the oldest counting one ages out", () => {
  assert.deepEqual(lockoutState({ judgeFailures: times(JUDGE_MAX_FAILURES - 1), now }), { locked: false });
  const fails = times(JUDGE_MAX_FAILURES, 60_000); // 1..5 minutes ago
  const state = lockoutState({ judgeFailures: fails, now });
  assert.equal(state.locked, true);
  assert.equal(state.scope, "judge");
  assert.equal(state.until.getTime(), now - 5 * 60_000 + LOCKOUT_WINDOW_MS);
  assert.equal(minutesUntil(state.until, now), 10);
});

test("old failures and failures before a reset don't count", () => {
  const old = times(JUDGE_MAX_FAILURES, 1000).map((d) => new Date(d.getTime() - LOCKOUT_WINDOW_MS));
  assert.equal(lockoutState({ judgeFailures: old, now }).locked, false);
  assert.equal(lockoutState({ judgeFailures: times(JUDGE_MAX_FAILURES), judgeResetAt: ago(500), now }).locked, false);
  assert.equal(lockoutState({ judgeFailures: times(JUDGE_MAX_FAILURES), judgeResetAt: ago(10 * 60_000), now }).locked, true);
});

test("the pageant-wide lock wins and has its own reset", () => {
  const many = times(PAGEANT_MAX_FAILURES, 1000);
  const state = lockoutState({ pageantFailures: many, judgeFailures: times(JUDGE_MAX_FAILURES), now });
  assert.equal(state.scope, "pageant");
  assert.equal(lockoutState({ pageantFailures: many, pageantResetAt: ago(0), now }).locked, false);
  assert.equal(lockoutState({ pageantFailures: times(PAGEANT_MAX_FAILURES - 1), now }).locked, false);
});

test("future-dated failures are ignored", () => {
  const future = Array.from({ length: 10 }, () => new Date(now + 60_000));
  assert.equal(lockoutState({ judgeFailures: future, now }).locked, false);
});
