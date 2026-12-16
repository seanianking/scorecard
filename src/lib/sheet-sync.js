// Offline-tolerant saving for the judge's score sheet (ROADMAP must-have: offline first).
//
// A "section" is one judge's work on one contestant in one category: its scores, checklist ticks and
// comment. Every edit is written to localStorage straight away (synchronously, so closing the tab can't
// lose it), then sent to the server in batches. Each section carries a version: a millisecond timestamp
// that only goes up. The server keeps the newest version of each section ("last write wins"), which is
// safe because every section belongs to exactly one judge.
//
// Pure functions with the storage passed in, so they run in unit tests as well as the browser.

const PREFIX = "scorecard:sheet:v1";

/** Largest number of sections sent in one request. */
export const MAX_BATCH = 50;

/** One localStorage key per section, so two edits never read-modify-write the same value. */
export function queuePrefix(userId, judgeId) {
  return `${PREFIX}:${userId}:${judgeId}:`;
}

/**
 * Where unsent sections go when they're no longer on the judge's sheet (for example the director
 * narrowed their assignment). They aren't sent, but they're kept, and moved back to the queue if the
 * section returns to the sheet. Deliberately not under queuePrefix, so the sync engine ignores them.
 */
export function parkedPrefix(userId, judgeId) {
  return `${PREFIX}:parked:${userId}:${judgeId}:`;
}

/** Moves an entry between the queue and the parked area (both keyed by sectionKey). */
export function moveEntry(storage, fromPrefix, toPrefix, key) {
  const raw = storage.getItem(fromPrefix + key);
  if (raw === null) return;
  const existing = storage.getItem(toPrefix + key);
  // Keep whichever copy is newer if both exist.
  try {
    if (existing !== null && JSON.parse(existing).version >= JSON.parse(raw).version) {
      storage.removeItem(fromPrefix + key);
      return;
    }
  } catch {
    // Unreadable copy: overwrite it.
  }
  storage.setItem(toPrefix + key, raw);
  storage.removeItem(fromPrefix + key);
}

/**
 * Sets aside queued sections that aren't on the judge's sheet (knownKeys) and brings back parked
 * ones that are. Returns { parked, restored } counts.
 */
export function reconcileParked(storage, prefix, parked, knownKeys) {
  let restored = 0;
  for (const key of readQueue(storage, parked).keys()) {
    if (knownKeys.has(key)) {
      moveEntry(storage, parked, prefix, key);
      restored++;
    }
  }
  let parkedCount = 0;
  for (const key of readQueue(storage, prefix).keys()) {
    if (!knownKeys.has(key)) {
      moveEntry(storage, prefix, parked, key);
      parkedCount++;
    }
  }
  return { parked: parkedCount, restored };
}

export function sectionKey(contestantId, eventId) {
  return `${contestantId}:${eventId}`;
}

/** A version newer than the clock reading and every version this section has had. */
export function nextVersion(now, ...floors) {
  return Math.max(Math.floor(now), ...floors.filter((f) => Number.isFinite(f)).map((f) => f + 1));
}

export function emptySection() {
  return { scores: {}, ticks: [], comment: "", version: 0 };
}

/**
 * Section state on the sheet -> the entry stored on the tablet and sent to the server.
 * A score the judge cleared is sent as null so the server removes it; scores never touched are left out.
 */
export function toEntry(contestantId, eventId, section, version) {
  return {
    contestantId,
    eventId,
    version,
    scores: Object.entries(section.scores).map(([criterionId, value]) => ({ criterionId, value: value ?? null })),
    ticks: [...new Set(section.ticks)].sort(),
    comment: section.comment,
  };
}

/** Entry -> section state on the sheet. */
export function toSection(entry) {
  return {
    scores: Object.fromEntries(entry.scores.map((s) => [s.criterionId, s.value])),
    ticks: [...entry.ticks],
    comment: entry.comment,
    version: entry.version,
  };
}

function isEntry(value) {
  return (
    value &&
    typeof value.contestantId === "string" &&
    typeof value.eventId === "string" &&
    Number.isFinite(value.version) &&
    Array.isArray(value.scores) &&
    Array.isArray(value.ticks) &&
    typeof value.comment === "string"
  );
}

/** Every unsynced section on this tablet for this judge, keyed by sectionKey. */
export function readQueue(storage, prefix) {
  const entries = new Map();
  const keys = [];
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue;
    try {
      const entry = JSON.parse(storage.getItem(key));
      if (isEntry(entry)) entries.set(key.slice(prefix.length), entry);
    } catch {
      // A corrupt value can't be recovered; leave it for the next successful save to overwrite.
    }
  }
  return entries;
}

export function writeQueued(storage, prefix, entry) {
  storage.setItem(prefix + sectionKey(entry.contestantId, entry.eventId), JSON.stringify(entry));
}

/** Removes a queued section once the server has it, unless it was edited again after it was sent. */
export function clearQueued(storage, prefix, key, version) {
  const raw = storage.getItem(prefix + key);
  if (raw === null) return;
  try {
    if (JSON.parse(raw).version !== version) return;
  } catch {
    // Unreadable: fall through and remove it.
  }
  storage.removeItem(prefix + key);
}

/**
 * Combines what the server has with this tablet's unsynced sections. A queued section wins when it's
 * newer than the server's copy; otherwise it's already saved (or was replaced from another device),
 * and its key is returned in `settled` so it can be removed from the queue.
 */
export function mergeQueued(serverSections, queued) {
  const merged = new Map(serverSections);
  const settled = [];
  for (const [key, entry] of queued) {
    const server = serverSections.get(key);
    if (!server || entry.version > (server.version ?? 0)) merged.set(key, toSection(entry));
    else settled.push(key);
  }
  return { merged, settled };
}

const RETRY_DELAYS = [2000, 5000, 10000, 20000, 30000];

/** How long to wait before retrying after `failures` failed attempts in a row. */
export function retryDelay(failures) {
  return RETRY_DELAYS[Math.min(Math.max(failures, 1), RETRY_DELAYS.length) - 1];
}
