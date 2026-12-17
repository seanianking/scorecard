"use server";

// Importing a judge's scores from a tablet that has no internet (ROADMAP item 10, tabulator side).
//
// The tablet hands over a signed transfer (a file or a run of QR codes, see src/lib/transfer.js). The
// director or a tabulator imports it here, and the scores are saved exactly as if the tablet had
// synced: same checks, same newest-wins rule per section, and the change log shows the judge as the
// one who entered them. Importing the same transfer twice, or the tablet syncing later, changes nothing.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/access";
import { audit } from "@/lib/audit";
import { MAX_BATCH } from "@/lib/sheet-sync";
import { saveSections, SheetLocked } from "@/lib/sheet-store";
import { MAX_IMPORT_ENTRIES, SyncEntry } from "@/lib/sync-schema";
import { MAX_TRANSFER_BYTES, TransferError, parseTransfer, verifySignature } from "@/lib/transfer";

const Entries = z.array(SyncEntry).max(MAX_IMPORT_ENTRIES);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const NOT_FOUND = "This transfer couldn't be matched to a judge on this pageant.";
const UNVERIFIED =
  "This transfer couldn't be verified. It may have been changed, come from another tablet, or been made before the judge's PIN was reset.";

/** "12 sections: 10 saved, 2 already newer on the server, 1 couldn't be saved". */
function describe({ total, saved, unchanged, stale, invalid }) {
  const parts = [`${saved} saved`];
  if (unchanged) parts.push(`${unchanged} already on the server`);
  if (stale) parts.push(`${stale} already newer on the server`);
  if (invalid) parts.push(`${invalid} couldn't be saved`);
  return `${plural(total, "section")}: ${parts.join(", ")}`;
}

export async function importTransfer(pageantId, _prev, formData) {
  const { user, pageant } = await requireStaff(pageantId);

  const raw = formData?.get("transfer");
  if (typeof raw !== "string" || !raw.trim()) return { error: "Choose a transfer file or scan the codes first." };
  if (raw.length > MAX_TRANSFER_BYTES) return { error: "The file is too large to be a score transfer." };

  let parsed;
  try {
    parsed = parseTransfer(raw);
  } catch (error) {
    if (error instanceof TransferError) return { error: error.message };
    throw error;
  }
  const { body, bodyText, sig } = parsed;
  if (body.pageantId !== pageantId) return { error: "This transfer is for a different pageant." };

  const judge = await db.judge.findFirst({
    where: { id: body.judgeId, pageantId },
    include: { user: { select: { id: true, name: true } } },
  });
  if (!judge) return { error: NOT_FOUND };
  if (!verifySignature(bodyText, sig, judge.transferKey)) return { error: UNVERIFIED };

  const checked = Entries.safeParse(body.entries);
  if (!checked.success) {
    return {
      error:
        body.entries.length > MAX_IMPORT_ENTRIES
          ? "This transfer has more changes than one judge's sheet can hold, so it can't be imported."
          : "Some changes in this transfer weren't in the expected format, so nothing was imported.",
    };
  }
  const entries = checked.data;

  // Judge N, counting judges oldest first, as on the Scoring grid.
  const number =
    (await db.judge.count({
      where: {
        pageantId,
        OR: [{ createdAt: { lt: judge.createdAt } }, { createdAt: judge.createdAt, id: { lt: judge.id } }],
      },
    })) + 1;
  const judgeLabel = `Judge ${number}`;
  const judgeName = judge.user?.name || judgeLabel;
  const createdAt = Number.isFinite(body.createdAt) ? body.createdAt : null;

  if (pageant.status !== "JUDGING") return { error: "Judging is closed, so scores can't be imported." };
  if (judge.submittedAt) {
    return { error: `${judgeLabel} (${judgeName}) has submitted; reopen their scores first, then import again.` };
  }

  const summary = { judgeName, saved: 0, unchanged: 0, stale: 0, invalid: 0, total: entries.length, createdAt };
  if (!entries.length) {
    return { ok: true, message: `There was nothing new in ${judgeName}'s transfer.`, summary };
  }

  // The judge entered these scores, so the change log shows them as the actor for each score.
  const actor = { id: judge.user?.id ?? judge.userId, name: judge.user?.name ?? judgeLabel };
  let locked = null;
  for (let i = 0; i < entries.length; i += MAX_BATCH) {
    try {
      const { results } = await saveSections({
        judge,
        pageant,
        actor,
        entries: entries.slice(i, i + MAX_BATCH),
        rejectFuture: true,
      });
      for (const r of results) {
        if (r.outcome === "saved" && r.unchanged) summary.unchanged++;
        else if (r.outcome === "saved") summary.saved++;
        else if (r.outcome === "stale") summary.stale++;
        else summary.invalid++;
      }
    } catch (error) {
      if (!(error instanceof SheetLocked)) throw error;
      locked = error.state;
      break;
    }
  }

  const made = createdAt ? new Date(createdAt).toISOString() : "an unknown time";
  await audit(db, pageantId, { id: user.id, name: user.name }, {
    action: "SCORES_IMPORTED",
    judgeId: judge.id,
    subject: `${judgeLabel} · ${judgeName}`,
    after: locked ? `${describe(summary)} (stopped: ${locked === "submitted" ? "judge submitted" : "judging closed"})` : describe(summary),
    reason: `Imported from a tablet file/QR (made ${made})`,
  });

  revalidatePath(`/manage/${pageantId}`, "layout");
  revalidatePath(`/judge/${pageantId}`, "layout");

  if (locked) {
    const why =
      locked === "submitted"
        ? `${judgeLabel} (${judgeName}) has submitted; reopen their scores first, then import again`
        : "Judging is closed";
    return {
      error: `${why}. ${plural(summary.saved, "section")} ${summary.saved === 1 ? "was" : "were"} saved before that.`,
      summary,
    };
  }
  return { ok: true, summary };
}
