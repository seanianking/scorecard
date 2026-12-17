// Moving a judge's scores to the tabulator with no internet at all (ROADMAP item 10).
//
// The tablet packs the changes it hasn't been able to send (its sync queue, see sheet-sync.js) into a
// signed transfer: a file to AirDrop or a series of QR codes to scan. The director or tabulator imports
// it on the Scoring tab, and the server saves it exactly as if the tablet had synced (same checks, same
// newest-wins rule, so importing twice or syncing later changes nothing).
//
// Signing: each judge has a random transfer key, given to their tablet with the score sheet. The
// tablet signs with HMAC-SHA256 (src/lib/sha256.js); the server checks the signature against that
// judge's key, so a file can't be forged or edited by anyone without that judge's tablet.
//
// Text form:   {"scorecardTransfer":1,"body":"<JSON string>","sig":"<hex>"}
// body JSON:   { pageantId, judgeId, judgeName, createdAt (ms), entries: [entry from toEntry()] }
// QR chunks:   "SCT1:<id>:<index>/<count>:<part>" — the text in base64url, split into parts; id is the
//              first 8 characters of the signature, so chunks from different transfers never mix.

import { equalHex, hmacSha256, toHex } from "./sha256.js";

export const TRANSFER_FORMAT = 1;
export const CHUNK_TAG = "SCT1";
export const CHUNK_SIZE = 600; // characters of base64url per QR code; small enough to scan off a screen
export const MAX_TRANSFER_BYTES = 1_000_000; // same cap as the sync route
export const MAX_CHUNKS = 2000;

// ---------------------------------------------------------------------------------------- base64url

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new TransferError("This doesn't look like a Scorecard transfer.");
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export class TransferError extends Error {}

// ------------------------------------------------------------------------------------- sign / verify

export function signBody(bodyText, key) {
  return toHex(hmacSha256(key, bodyText));
}

/** Builds the signed transfer text for a judge's unsent entries. */
export function buildTransfer({ pageantId, judgeId, judgeName = "", entries, createdAt = Date.now() }, key) {
  if (!key) throw new TransferError("This tablet has no transfer key yet. Open the score sheet once while online.");
  const body = JSON.stringify({ pageantId, judgeId, judgeName, createdAt, entries });
  return JSON.stringify({ scorecardTransfer: TRANSFER_FORMAT, body, sig: signBody(body, key) });
}

/**
 * Reads transfer text without checking the signature (the server does that with the judge's key).
 * Returns { body: parsed body, bodyText, sig } or throws TransferError with a friendly message.
 */
export function parseTransfer(text) {
  if (typeof text !== "string" || !text.trim()) throw new TransferError("The file is empty.");
  if (text.length > MAX_TRANSFER_BYTES) throw new TransferError("The file is too large to be a score transfer.");
  let outer;
  try {
    outer = JSON.parse(text);
  } catch {
    throw new TransferError("This doesn't look like a Scorecard transfer.");
  }
  if (outer?.scorecardTransfer !== TRANSFER_FORMAT || typeof outer.body !== "string" || typeof outer.sig !== "string") {
    throw new TransferError("This doesn't look like a Scorecard transfer, or it's from a newer version.");
  }
  let body;
  try {
    body = JSON.parse(outer.body);
  } catch {
    throw new TransferError("The transfer is damaged.");
  }
  if (!body || typeof body.pageantId !== "string" || typeof body.judgeId !== "string" || !Array.isArray(body.entries)) {
    throw new TransferError("The transfer is damaged.");
  }
  return { body, bodyText: outer.body, sig: outer.sig };
}

/** True when `sig` is the HMAC of `bodyText` under `key`. */
export function verifySignature(bodyText, sig, key) {
  if (!key) return false;
  return equalHex(signBody(bodyText, key), String(sig).toLowerCase());
}

// -------------------------------------------------------------------------------------- QR chunking

/** Splits transfer text into QR-sized chunk strings. */
export function toChunks(text, size = CHUNK_SIZE) {
  const { sig } = parseTransfer(text);
  const data = bytesToBase64Url(new TextEncoder().encode(text));
  const count = Math.max(1, Math.ceil(data.length / size));
  if (count > MAX_CHUNKS) throw new TransferError("Too much to send as QR codes. Use the file instead.");
  const id = sig.slice(0, 8);
  return Array.from({ length: count }, (_, i) => `${CHUNK_TAG}:${id}:${i + 1}/${count}:${data.slice(i * size, (i + 1) * size)}`);
}

/** Parses one scanned QR string, or returns null if it isn't a transfer chunk. */
export function parseChunk(raw) {
  const m = /^SCT1:([0-9a-f]{8}):(\d{1,4})\/(\d{1,4}):([A-Za-z0-9_-]*)$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  const index = Number(m[2]);
  const count = Number(m[3]);
  if (count < 1 || count > MAX_CHUNKS || index < 1 || index > count) return null;
  return { id: m[1], index, count, part: m[4] };
}

/**
 * Collects scanned chunks. add(raw) returns { status: "added" | "duplicate" | "ignored" | "other",
 * have, count }; "other" means the chunk belongs to a different transfer than the first one scanned.
 * text() returns the transfer text once every chunk is in, else null. missing() lists chunk numbers.
 */
export function createChunkCollector() {
  let id = null;
  let count = 0;
  const parts = new Map();
  return {
    add(raw) {
      const chunk = parseChunk(raw);
      if (!chunk) return { status: "ignored", have: parts.size, count };
      if (id === null) {
        id = chunk.id;
        count = chunk.count;
      }
      if (chunk.id !== id || chunk.count !== count) return { status: "other", have: parts.size, count };
      if (parts.has(chunk.index)) return { status: "duplicate", have: parts.size, count };
      parts.set(chunk.index, chunk.part);
      return { status: "added", have: parts.size, count };
    },
    missing() {
      return Array.from({ length: count }, (_, i) => i + 1).filter((i) => !parts.has(i));
    },
    text() {
      if (!count || parts.size !== count) return null;
      const data = Array.from({ length: count }, (_, i) => parts.get(i + 1)).join("");
      return new TextDecoder().decode(base64UrlToBytes(data));
    },
    reset() {
      id = null;
      count = 0;
      parts.clear();
    },
  };
}

// ------------------------------------------------------------------------------- tablet lock (item 9)

/** What the tablet stores for its lock PIN: a salted hash, never the PIN. */
export function lockPinHash(pin, salt) {
  return toHex(hmacSha256(`scorecard-lock:${salt}`, String(pin)));
}

/** The hash of the director's tablet unlock code that's sent to judge tablets (pageant-scoped). */
export function unlockCodeHash(code, pageantId) {
  return toHex(hmacSha256(`scorecard-unlock:${pageantId}`, String(code)));
}
