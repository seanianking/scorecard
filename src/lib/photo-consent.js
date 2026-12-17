import "server-only";
import { db } from "./db";
import { PHOTO_JUDGING, latestConsents } from "./consent";

/**
 * Contestants (of those given) whose newest photo-for-judging answer is "no" (ROADMAP item 12). Judges
 * don't get their photo, even if one was uploaded before or by the director. With no answer on record
 * (older entries, or a director's check-in photo) the photo is shown as before.
 */
export async function photoDeclinedIds(contestantIds) {
  if (!contestantIds.length) return new Set();
  const records = await db.consent.findMany({
    where: { contestantId: { in: contestantIds }, kind: PHOTO_JUDGING },
    select: { id: true, contestantId: true, kind: true, granted: true, createdAt: true },
  });
  const byContestant = new Map();
  for (const r of records) {
    if (!byContestant.has(r.contestantId)) byContestant.set(r.contestantId, []);
    byContestant.get(r.contestantId).push(r);
  }
  const declined = new Set();
  for (const [id, list] of byContestant) {
    if (latestConsents(list)[PHOTO_JUDGING]?.granted === false) declined.add(id);
  }
  return declined;
}
