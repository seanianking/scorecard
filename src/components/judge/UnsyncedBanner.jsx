"use client";

// Shown on the judge's contestant list. If a score sheet was closed before everything reached the
// server (connection dropped, tablet put to sleep), its changes are still queued on this tablet. This
// sends them and says so while they're waiting, so a judge never assumes unsent scores are saved.

import { useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSyncEngine } from "@/components/judge/useSheetSync";
import { describeSync } from "@/components/judge/SyncStatus";

const TONES = {
  neutral: "border-plum-200 bg-plum-50 text-plum-900",
  amber: "border-amber-300 bg-amber-50 text-amber-900",
  red: "border-red-300 bg-red-50 text-red-800",
  green: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

/**
 * @param pageantId  the pageant being judged
 * @param prefix     queuePrefix(userId, judgeId) from src/lib/sheet-sync.js (the same one the sheet uses)
 * @param sheetHref  where to open the score sheet, for problems the judge has to fix there
 */
export default function UnsyncedBanner({ pageantId, prefix, parkedPrefix, knownKeys, sheetHref }) {
  const known = useMemo(() => (knownKeys ? new Set(knownKeys) : undefined), [knownKeys]);
  const router = useRouter();
  const { status } = useSyncEngine({ pageantId, prefix, parkedPrefix, knownKeys: known });
  const hadPending = useRef(false);

  // Once leftover changes reach the server, reload the list so its progress badges include them.
  useEffect(() => {
    if (status.pending > 0 && status.state !== "saved") hadPending.current = true;
    else if (status.state === "saved" && hadPending.current) {
      hadPending.current = false;
      router.refresh();
    }
  }, [status, router]);

  // Nothing waiting on this tablet: nothing to say. ("storage" with nothing pending only means this
  // browser can't keep a queue; the score sheet itself warns about that.)
  if (status.state === "saved" || status.pending === 0) return null;

  const { tone, text, detail, href, action } = describeSync(status);
  const fixOnSheet = status.state === "error" && status.message?.includes("highlighted");

  return (
    <div role="status" aria-live="polite" className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm ${TONES[tone] ?? TONES.neutral}`}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {status.state === "saving" || status.state === "waiting"
            ? `Sending changes saved on this tablet… (${status.pending} waiting)`
            : text}
        </p>
        <p className="mt-0.5 opacity-90">
          {fixOnSheet
            ? "The server refused some changes. Open the score sheet to see which sections need another look."
            : status.state === "saving" || status.state === "waiting"
              ? "Some scores from an earlier session hadn't reached the server yet. Keep this page open until this message goes away."
              : detail}
        </p>
      </div>
      {href && (
        <a href={href} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-md bg-white/70 px-3 font-medium underline">
          {action}
        </a>
      )}
      {fixOnSheet && sheetHref && (
        <Link href={sheetHref} className="inline-flex min-h-11 items-center rounded-md bg-white/70 px-3 font-medium underline">
          Open score sheet
        </Link>
      )}
    </div>
  );
}
