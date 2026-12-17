import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { equalHex, hmacSha256, sha256, toHex } from "../src/lib/sha256.js";
import {
  CHUNK_SIZE,
  TransferError,
  buildTransfer,
  createChunkCollector,
  lockPinHash,
  parseChunk,
  parseTransfer,
  toChunks,
  unlockCodeHash,
  verifySignature,
} from "../src/lib/transfer.js";

test("sha256 matches node:crypto, including block boundaries and UTF-8", () => {
  const inputs = ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "a".repeat(1000), "Zoë — ✓ 🎀"];
  for (const s of inputs) assert.equal(toHex(sha256(s)), createHash("sha256").update(s).digest("hex"), JSON.stringify(s));
  const bytes = randomBytes(777);
  assert.equal(toHex(sha256(new Uint8Array(bytes))), createHash("sha256").update(bytes).digest("hex"));
});

test("hmacSha256 matches node:crypto for short and long keys", () => {
  for (const key of ["k", "x".repeat(64), "y".repeat(100)]) {
    for (const msg of ["", "message", "z".repeat(300)]) {
      assert.equal(toHex(hmacSha256(key, msg)), createHmac("sha256", key).update(msg).digest("hex"));
    }
  }
});

test("equalHex", () => {
  assert.equal(equalHex("abcd", "abcd"), true);
  assert.equal(equalHex("abcd", "abce"), false);
  assert.equal(equalHex("abcd", "abc"), false);
  assert.equal(equalHex(null, "a"), false);
});

const entries = [
  { contestantId: "c1", eventId: "e1", version: 1_700_000_000_000, scores: [{ criterionId: "k1", value: 8.5 }], ticks: ["t1"], comment: "Lovely — ✓" },
  { contestantId: "c2", eventId: "e1", version: 1_700_000_000_500, scores: [{ criterionId: "k1", value: null }], ticks: [], comment: "" },
];
const meta = { pageantId: "p1", judgeId: "j1", judgeName: "Pat", createdAt: 1_700_000_001_000, entries };

test("a transfer round-trips and verifies only with the right key", () => {
  const text = buildTransfer(meta, "secret-key");
  const { body, bodyText, sig } = parseTransfer(text);
  assert.deepEqual(body, meta);
  assert.equal(verifySignature(bodyText, sig, "secret-key"), true);
  assert.equal(verifySignature(bodyText, sig, "other-key"), false);
  assert.equal(verifySignature(bodyText, sig, ""), false);
  // Tampering with the body breaks the signature.
  const tampered = JSON.parse(text);
  tampered.body = tampered.body.replace("8.5", "9.5");
  const t = parseTransfer(JSON.stringify(tampered));
  assert.equal(verifySignature(t.bodyText, t.sig, "secret-key"), false);
});

test("parseTransfer gives friendly errors", () => {
  for (const bad of ["", "not json", "{}", '{"scorecardTransfer":2,"body":"{}","sig":"x"}', '{"scorecardTransfer":1,"body":"nope","sig":"x"}']) {
    assert.throws(() => parseTransfer(bad), TransferError, bad);
  }
  assert.throws(() => buildTransfer(meta, ""), TransferError);
});

test("QR chunks reassemble in any order, ignore duplicates and other transfers", () => {
  const big = { ...meta, entries: Array.from({ length: 40 }, (_, i) => ({ ...entries[0], contestantId: `c${i}`, comment: "x".repeat(50) })) };
  const text = buildTransfer(big, "secret-key");
  const chunks = toChunks(text);
  assert.ok(chunks.length > 3);
  for (const c of chunks) assert.ok(c.length <= CHUNK_SIZE + 30);
  const collector = createChunkCollector();
  const shuffled = [...chunks].reverse();
  assert.equal(collector.add(shuffled[0]).status, "added");
  assert.equal(collector.add(shuffled[0]).status, "duplicate");
  assert.equal(collector.add("hello").status, "ignored");
  const other = toChunks(buildTransfer({ ...meta, judgeId: "j2" }, "k2"))[0];
  assert.equal(collector.add(other).status, "other");
  assert.equal(collector.text(), null);
  for (const c of shuffled.slice(1)) collector.add(c);
  assert.deepEqual(collector.missing(), []);
  assert.equal(collector.text(), text);
});

test("parseChunk rejects malformed chunks", () => {
  assert.equal(parseChunk("SCT1:abcdef12:0/3:xx"), null);
  assert.equal(parseChunk("SCT1:abcdef12:4/3:xx"), null);
  assert.equal(parseChunk("SCT1:ABCDEF12:1/3:xx"), null);
  assert.equal(parseChunk("SCT1:abcdef12:1/3:x y"), null);
  assert.deepEqual(parseChunk(" SCT1:abcdef12:2/3:ab-_ "), { id: "abcdef12", index: 2, count: 3, part: "ab-_" });
});

test("lock hashes are salted and scoped", () => {
  assert.notEqual(lockPinHash("1234", "a"), lockPinHash("1234", "b"));
  assert.equal(lockPinHash("1234", "a"), lockPinHash("1234", "a"));
  assert.notEqual(unlockCodeHash("123456", "p1"), unlockCodeHash("123456", "p2"));
});
