"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { audit } from "@/lib/audit";

// ---------- Tabulators (director) ----------
// Tabulators join through a Tabulator invite link (see acceptInvite in ./people.js).

/** Removes a tabulator from this pageant. They lose access straight away (every page checks on each request). */
export async function removeTabulator(pageantId, tabulatorId) {
  const { user } = await requireDirector(pageantId);
  if (typeof tabulatorId !== "string" || !tabulatorId) return { error: "That tabulator no longer exists." };
  await db.$transaction(async (tx) => {
    const tabulator = await tx.tabulator.findFirst({
      where: { id: tabulatorId, pageantId },
      select: { id: true, user: { select: { name: true, email: true } } },
    });
    if (!tabulator) return;
    await tx.tabulator.delete({ where: { id: tabulator.id } });
    await audit(tx, pageantId, { id: user.id, name: user.name }, {
      action: "TABULATOR_REMOVED",
      subject: tabulator.user?.name || tabulator.user?.email || "Unnamed tabulator",
      before: "Could see scoring, results, printouts and exports",
      after: "Removed",
    });
  });
  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath("/dashboard");
  return { ok: true };
}
