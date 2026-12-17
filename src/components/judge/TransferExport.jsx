"use client";

// Sending scores with no internet at all (ROADMAP item 10, tablet side). Packs the changes this tablet
// hasn't been able to send (its sync queue) into a signed transfer, shown as QR codes for the tabulator
// to scan or saved as a file to AirDrop. Nothing is removed from the tablet: it still syncs normally
// when the connection comes back, and the server ignores anything it already has.
//
// Everything here runs in the browser from data already on the tablet, so it keeps working on a page
// that was loaded before the internet went down.

import { useCallback, useEffect, useMemo, useState } from "react";
import TransferQr from "@/components/judge/TransferQr";
import { rememberTransferKey } from "@/components/judge/TransferKeyStore";
import { queuePrefix, readQueue } from "@/lib/sheet-sync";
import { buildTransfer, toChunks } from "@/lib/transfer";

const AUTOPLAY_MS = 1500;
const COUNT_REFRESH_MS = 2000;

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const button =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} bg-plum-700 text-white hover:bg-plum-800`;
const secondary = `${button} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50`;

/** The queued entries, or null when this tablet's storage can't be read. */
function readEntries(prefix, getStore) {
  try {
    return [...readQueue(getStore?.() ?? window.localStorage, prefix).values()];
  } catch {
    return null;
  }
}

/** Identifies exactly which section versions are queued, so codes made earlier can be spotted as old. */
function fingerprintOf(entries) {
  return (entries ?? [])
    .map((e) => `${e.contestantId}:${e.eventId}:${e.version}`)
    .sort()
    .join("|");
}

function stamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function fileNameFor(judgeName, date) {
  const name =
    String(judgeName ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "judge";
  return `scores-${name}-${stamp(date)}.json`;
}

function timeOf(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * @param transferKey  this judge's key when the page was loaded online; otherwise the one stored on the
 *                     tablet earlier is used (see TransferKeyStore)
 */
export default function TransferExport({ pageantId, judgeId, judgeName, userId, transferKey, getStore }) {
  const prefix = useMemo(() => queuePrefix(userId, judgeId), [userId, judgeId]);
  const [mounted, setMounted] = useState(false);
  const [key, setKey] = useState(transferKey || null);
  const [pending, setPending] = useState(0);
  const [fingerprint, setFingerprint] = useState("");
  const [unreadable, setUnreadable] = useState(false);
  const [online, setOnline] = useState(true);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [codes, setCodes] = useState(null); // { chunks, count (changes), createdAt }
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState(false);

  useEffect(() => {
    setMounted(true);
    setKey(rememberTransferKey(userId, judgeId, transferKey));
    setOnline(navigator.onLine !== false);
    try {
      const probe = new File(["{}"], "probe.json", { type: "application/json" });
      setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
  }, [userId, judgeId, transferKey]);

  // Keep the count current: the sheet may still be sending (or queueing) in another tab.
  useEffect(() => {
    const refresh = () => {
      const entries = readEntries(prefix, getStore);
      setUnreadable(entries === null);
      setPending(entries?.length ?? 0);
      setFingerprint(fingerprintOf(entries));
      setOnline(navigator.onLine !== false);
    };
    refresh();
    const timer = setInterval(refresh, COUNT_REFRESH_MS);
    window.addEventListener("storage", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [prefix, getStore]);

  useEffect(() => {
    if (!autoplay || !codes || codes.chunks.length < 2) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % codes.chunks.length), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [autoplay, codes]);

  /** The signed transfer text for everything queued right now, or null (with the reason shown). */
  const makeTransfer = useCallback(() => {
    setError(null);
    setNotice(null);
    const entries = readEntries(prefix, getStore);
    if (entries === null) {
      setError("This tablet won't let the page read its saved scores, so they can't be sent this way.");
      return null;
    }
    if (!entries.length) {
      setPending(0);
      setError("There's nothing left to send: everything has already reached the server.");
      return null;
    }
    try {
      const createdAt = Date.now();
      return {
        text: buildTransfer({ pageantId, judgeId, judgeName: judgeName ?? "", entries, createdAt }, key),
        count: entries.length,
        createdAt,
        fingerprint: fingerprintOf(entries),
      };
    } catch (e) {
      setError(e?.message || "Couldn't prepare the scores.");
      return null;
    }
  }, [prefix, getStore, pageantId, judgeId, judgeName, key]);

  function showCodes() {
    const transfer = makeTransfer();
    if (!transfer) return;
    try {
      setCodes({
        chunks: toChunks(transfer.text),
        count: transfer.count,
        createdAt: transfer.createdAt,
        fingerprint: transfer.fingerprint,
      });
      setIndex(0);
      setAutoplay(false);
    } catch (e) {
      setError(e?.message || "Couldn't make the QR codes. Save a file instead.");
    }
  }

  function transferFile() {
    const transfer = makeTransfer();
    if (!transfer) return null;
    const name = fileNameFor(judgeName, new Date(transfer.createdAt));
    return { transfer, name, blob: new Blob([transfer.text], { type: "application/json" }) };
  }

  function saveFile() {
    const made = transferFile();
    if (!made) return;
    const url = URL.createObjectURL(made.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = made.name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNotice(`Saved ${made.name} with ${plural(made.transfer.count, "change")}. Send it to the director or tabulator.`);
  }

  async function shareFile() {
    const made = transferFile();
    if (!made) return;
    try {
      const file = new File([made.blob], made.name, { type: "application/json" });
      await navigator.share({ files: [file], title: "Scores" });
      setNotice(`Shared ${made.name} with ${plural(made.transfer.count, "change")}.`);
    } catch (e) {
      if (e?.name === "AbortError") return; // the judge closed the share sheet
      setError("Couldn't open sharing on this tablet. Use “Save as a file” instead.");
    }
  }

  if (!mounted) return <p className="text-sm text-stone-500">Checking this tablet…</p>;

  if (!key) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">This tablet can't send scores without internet yet</p>
        <p className="mt-1">
          {online
            ? "Reload this page, or open your judging home page, and it will be set up."
            : "It needs to open your judging home page once while connected to the internet. Your scores are still safe on this tablet and will be sent automatically when the connection comes back."}
        </p>
      </div>
    );
  }

  const stale = codes && fingerprint !== codes.fingerprint;
  const chunkCount = codes?.chunks.length ?? 0;

  return (
    <div className="grid gap-4">
      <div aria-live="polite">
        {unreadable ? (
          <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            This tablet won&rsquo;t let the page read its saved scores, so they can&rsquo;t be sent this way. Keep this
            page open; they&rsquo;re sent automatically when the connection comes back.
          </p>
        ) : pending === 0 ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            Everything is already saved to the server — nothing to send.
          </p>
        ) : (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            {plural(pending, "change")} not yet sent to the server.
          </p>
        )}
      </div>

      {pending > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={showCodes}>
            {codes ? "Make new QR codes" : "Show QR codes"}
          </button>
          <button type="button" className={secondary} onClick={saveFile}>
            Save as a file
          </button>
          {canShareFiles && (
            <button type="button" className={secondary} onClick={shareFile}>
              Share (AirDrop, Messages…)
            </button>
          )}
        </div>
      )}

      {error && <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {codes && (
        <section aria-label="QR codes" className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-sm text-stone-600">
            {plural(codes.count, "change")} as of {timeOf(codes.createdAt)}. Ask the tabulator to scan{" "}
            {chunkCount === 1 ? "this code" : "every code"} on the Scoring tab.
          </p>
          {stale && (
            <p className="text-sm font-medium text-amber-800">
              {pending === 0
                ? "These changes have since reached the server; scanning them again is harmless."
                : "You've changed scores since these codes were made. Make new QR codes to include everything."}
            </p>
          )}
          <TransferQr value={codes.chunks[index]} label={`QR code ${index + 1} of ${chunkCount}`} />
          <p className="text-center font-display text-2xl text-stone-900">
            Code {index + 1} of {chunkCount}
          </p>
          {chunkCount > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className={secondary}
                onClick={() => setIndex((i) => (i - 1 + chunkCount) % chunkCount)}
                aria-label="Previous code"
              >
                ‹ Previous
              </button>
              <button type="button" className={autoplay ? primary : secondary} aria-pressed={autoplay} onClick={() => setAutoplay((a) => !a)}>
                {autoplay ? "Stop auto-play" : "Auto-play"}
              </button>
              <button type="button" className={secondary} onClick={() => setIndex((i) => (i + 1) % chunkCount)} aria-label="Next code">
                Next ›
              </button>
            </div>
          )}
          <div className="flex justify-center">
            <button
              type="button"
              className={`${button} text-stone-600 hover:bg-stone-50`}
              onClick={() => {
                setCodes(null);
                setAutoplay(false);
              }}
            >
              Hide QR codes
            </button>
          </div>
        </section>
      )}

      <p className="text-xs text-stone-500">
        This doesn't remove anything from this tablet. It still sends your scores by itself when the internet comes back,
        and sending the same scores twice is harmless. The director imports them on the Scoring tab.
      </p>
    </div>
  );
}
