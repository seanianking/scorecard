"use server";

// The director's tablet unlock code (ROADMAP item 9). It unlocks any judge tablet in lock mode when a
// judge forgets their lock PIN. Tablets only ever receive a hash of it (src/app/judge/[id]/layout.js).
// The code itself is never put in the change log, which tabulators can read.

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireDirector, requireJudge } from "@/lib/access";
import { unlockCodeHash } from "@/lib/transfer";
import { audit } from "@/lib/audit";
import { generatePin } from "@/lib/pin";

/**
 * The current hash of the unlock code for a judge's tablet (null when there's no code), so a tablet that
 * has been moving between judging pages since the director changed the code still has the right one.
 */
export async function currentUnlockHash(pageantId) {
  const { pageant } = await requireJudge(pageantId);
  return pageant.tabletUnlockCode ? unlockCodeHash(pageant.tabletUnlockCode, pageant.id) : null;
}

/** Creates the tablet unlock code, or replaces it with a new one. Takes no form fields. */
export async function setTabletUnlockCode(pageantId, _prev, _formData) {
  const { user } = await requireDirector(pageantId);
  const code = generatePin();
  const hadCode = await db.$transaction(async (tx) => {
    const current = await tx.pageant.findUnique({ where: { id: pageantId }, select: { tabletUnlockCode: true } });
    await tx.pageant.update({ where: { id: pageantId }, data: { tabletUnlockCode: code } });
    await audit(tx, pageantId, { id: user.id, name: user.name }, {
      action: "TABLET_UNLOCK_CODE_CHANGED",
      subject: "Tablet unlock code",
      before: current?.tabletUnlockCode ? "set" : "none",
      after: current?.tabletUnlockCode ? "changed" : "set",
    });
    return Boolean(current?.tabletUnlockCode);
  });
  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/judge/${pageantId}`, "layout");
  return {
    ok: true,
    message: hadCode
      ? "New tablet unlock code made. Tablets pick it up the next time they're online and someone opens their unlock pad."
      : "Tablet unlock code made.",
  };
}
