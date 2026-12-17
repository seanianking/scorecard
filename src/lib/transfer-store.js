import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { generateToken } from "./auth";

// Each judge's transfer key (ROADMAP item 10): a random secret the judge's tablet uses to sign the
// scores it hands over without internet (src/lib/transfer.js). It's created the first time a judge
// page needs it and then never changes, so a tablet that stored it earlier keeps working offline.

/**
 * Returns the judge's transfer key, creating it if there isn't one yet. Two requests racing to create
 * it agree on one key: only the first write (where the key is still null) lands, and both read it back.
 */
export async function ensureTransferKey(judgeId) {
  const judge = await db.judge.findUnique({ where: { id: judgeId }, select: { transferKey: true } });
  if (!judge) notFound(); // removed while the page was loading
  if (judge.transferKey) return judge.transferKey;

  await db.judge.updateMany({ where: { id: judgeId, transferKey: null }, data: { transferKey: generateToken(32) } });
  const saved = await db.judge.findUnique({ where: { id: judgeId }, select: { transferKey: true } });
  if (!saved?.transferKey) throw new Error("Couldn't create the transfer key.");
  return saved.transferKey;
}
