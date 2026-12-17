// What a tablet may send for its score sheet sections, shared by the sync route and offline transfer
// imports (ROADMAP item 10) so both accept exactly the same input.
import { z } from "zod";

const id = z.string().min(1).max(64);

export const SyncEntry = z.object({
  contestantId: id,
  eventId: id,
  version: z.number().int().positive().max(8.64e15),
  scores: z.array(z.object({ criterionId: id, value: z.number().finite().nullable() })).max(50),
  ticks: z.array(id).max(200),
  comment: z.string().max(10_000),
});

/** A judge's sheet has at most contestants × categories sections; this keeps an import bounded. */
export const MAX_IMPORT_ENTRIES = 5000;
