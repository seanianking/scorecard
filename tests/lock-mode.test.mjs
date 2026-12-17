import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOCK_COOLDOWN_MS,
  LOCK_MAX_TRIES,
  blockedFor,
  checkUnlock,
  createLockRecord,
  isLockPin,
  lockStorageKey,
  parseLockRecord,
  randomSalt,
  recordFailure,
  staysInJudging,
  allowedWhileLocked,
} from "../src/lib/lock-mode.js";
import { unlockCodeHash } from "../src/lib/transfer.js";

test("storage key is per user and judge", () => {
  assert.equal(lockStorageKey("u1", "j1"), "scorecard:lock:u1:j1");
});

test("lock PINs are 4 to 6 digits", () => {
  for (const ok of ["1234", "12345", "123456", "0000"]) assert.ok(isLockPin(ok), ok);
  for (const bad of ["123", "1234567", "12a4", "", " 1234", 1234, null]) assert.ok(!isLockPin(bad), String(bad));
});

test("salts are random hex", () => {
  const a = randomSalt();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, randomSalt());
  assert.match(randomSalt(null), /^[0-9a-f]{32}$/);
});

test("the record never holds the PIN", () => {
  const record = createLockRecord("4821", { salt: "abc", now: 5 });
  assert.deepEqual(Object.keys(record).sort(), ["blockedUntil", "failures", "lockedAt", "pinHash", "salt"]);
  assert.ok(!JSON.stringify(record).includes("4821"));
  assert.equal(record.lockedAt, 5);
  assert.throws(() => createLockRecord("12"));
});

test("parseLockRecord round-trips and rejects junk", () => {
  const record = createLockRecord("4821");
  assert.deepEqual(parseLockRecord(JSON.stringify(record)), record);
  for (const junk of [null, "", "nope", "{}", '{"salt":"a","pinHash":"xyz"}', "null"]) assert.equal(parseLockRecord(junk), null);
  const odd = parseLockRecord(JSON.stringify({ ...record, failures: -3, blockedUntil: "soon" }));
  assert.equal(odd.failures, 0);
  assert.equal(odd.blockedUntil, 0);
});

test("unlocks with the lock PIN or the director's code", () => {
  const record = createLockRecord("4821");
  const unlockHash = unlockCodeHash("135790", "p1");
  assert.equal(checkUnlock("4821", record, { unlockHash, pageantId: "p1" }), "pin");
  assert.equal(checkUnlock("135790", record, { unlockHash, pageantId: "p1" }), "code");
  assert.equal(checkUnlock("1111", record, { unlockHash, pageantId: "p1" }), null);
  // The code hash is pageant-scoped.
  assert.equal(checkUnlock("135790", record, { unlockHash, pageantId: "p2" }), null);
  // No code set: only the PIN works.
  assert.equal(checkUnlock("135790", record, {}), null);
  assert.equal(checkUnlock("", record, { unlockHash, pageantId: "p1" }), null);
  assert.equal(checkUnlock("48a1", record), null);
});

test("five wrong tries block entry for 30 seconds", () => {
  let record = createLockRecord("4821");
  const now = 1_000_000;
  for (let i = 1; i < LOCK_MAX_TRIES; i++) {
    record = recordFailure(record, now);
    assert.equal(record.failures, i);
    assert.equal(blockedFor(record, now), 0);
  }
  record = recordFailure(record, now);
  assert.equal(record.failures, 0);
  assert.equal(blockedFor(record, now), LOCK_COOLDOWN_MS);
  assert.equal(blockedFor(record, now + LOCK_COOLDOWN_MS), 0);
  // The block survives a reload.
  assert.equal(blockedFor(parseLockRecord(JSON.stringify(record)), now + 1000), LOCK_COOLDOWN_MS - 1000);
  // After it expires, counting starts again.
  record = recordFailure(record, now + LOCK_COOLDOWN_MS + 1);
  assert.equal(record.failures, 1);
  assert.equal(record.blockedUntil, 0);
});

test("staysInJudging keeps to this pageant's judge pages", () => {
  const origin = "http://venue.local:3000";
  assert.ok(staysInJudging("/judge/p1", "p1", origin));
  assert.ok(staysInJudging("/judge/p1/score/c1?event=e1", "p1", origin));
  assert.ok(staysInJudging("http://venue.local:3000/judge/p1/transfer", "p1", `${origin}/judge/p1`));
  assert.ok(!staysInJudging("/judge/p10", "p1", origin));
  assert.ok(!staysInJudging("/judge/p2", "p1", origin));
  assert.ok(!staysInJudging("/dashboard", "p1", origin));
  assert.ok(!staysInJudging("https://example.com/judge/p1", "p1", origin));
});

test("allowedWhileLocked lets through judging pages, photos and a new-tab sign-in only", () => {
  const origin = "http://venue.local:3000";
  assert.equal(allowedWhileLocked("/judge/p1/score/c1", "p1", origin), true);
  assert.equal(allowedWhileLocked("/api/photos/c1?v=3", "p1", origin), true);
  assert.equal(allowedWhileLocked("/login?next=/judge/p1", "p1", origin, { newTab: true }), true);
  assert.equal(allowedWhileLocked("/login?next=/judge/p1", "p1", origin), false);
  assert.equal(allowedWhileLocked("/dashboard", "p1", origin, { newTab: true }), false);
  assert.equal(allowedWhileLocked("/judge/p2", "p1", origin), false);
  assert.equal(allowedWhileLocked("http://evil.example/api/photos/x", "p1", origin), false);
  assert.equal(allowedWhileLocked("http://evil.example/login", "p1", origin, { newTab: true }), false);
});
