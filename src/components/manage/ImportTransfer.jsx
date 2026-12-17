"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Notice, Panel } from "@/components/ui";
import { MAX_TRANSFER_BYTES, TransferError, parseTransfer } from "@/lib/transfer";
import ImportTransferScanner from "./ImportTransferScanner";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed";
const PRIMARY = `${BUTTON} bg-plum-700 text-white hover:bg-plum-800 disabled:bg-plum-400`;
const SECONDARY = `${BUTTON} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 disabled:text-stone-400`;

function madeAt(ms) {
  if (!Number.isFinite(ms)) return "at an unknown time";
  const date = new Date(ms);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? `at ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : `on ${date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
}

/** Reads the transfer for the preview: names and counts only (the server checks everything again). */
function previewOf(text) {
  const { body } = parseTransfer(text);
  return {
    judgeName: typeof body.judgeName === "string" && body.judgeName.trim() ? body.judgeName.trim().slice(0, 100) : "A judge",
    count: body.entries.length,
    createdAt: Number.isFinite(body.createdAt) ? body.createdAt : null,
  };
}

function Summary({ result }) {
  const s = result.summary;
  if (!s) {
    return <Notice tone={result.ok ? "green" : "red"}>{result.ok ? result.message ?? "Imported." : result.error}</Notice>;
  }
  const clean = result.ok && s.stale === 0 && s.invalid === 0;
  return (
    <Notice tone={!result.ok ? "red" : clean ? "green" : "amber"}>
      <p className="font-medium">
        {result.ok ? `Imported ${s.judgeName}'s scores` : `${s.judgeName}'s scores were only partly imported`} (made{" "}
        {madeAt(s.createdAt)}).
      </p>
      {!result.ok && <p className="mt-1">{result.error}</p>}
      {result.ok && s.total === 0 ? (
        <p className="mt-1">{result.message ?? "There was nothing new to import."}</p>
      ) : (
        <ul className="mt-1 list-disc pl-5">
          <li>{plural(s.saved, "section")} saved.</li>
          {s.unchanged > 0 && (
            <li>
              {plural(s.unchanged, "section")} already on the server exactly as sent (imported or synced before), so
              nothing changed.
            </li>
          )}
          {s.stale > 0 && (
            <li>
              {plural(s.stale, "section")} already newer on the server (the tablet synced or was changed since), so
              {s.stale === 1 ? " it was" : " they were"} left as they are.
            </li>
          )}
          {s.invalid > 0 && (
            <li>
              {plural(s.invalid, "section")} couldn&rsquo;t be saved: the contestant or category is no longer on this
              judge&rsquo;s sheet, a score doesn&rsquo;t fit the score range, or the tablet&rsquo;s clock is ahead. Ask the judge
              to check their tablet.
            </li>
          )}
        </ul>
      )}
    </Notice>
  );
}

/**
 * "Import scores from a tablet (no internet)" on the Scoring tab (ROADMAP item 10). A judge's tablet
 * gives a transfer as a file (AirDrop, USB, email when there is signal) or a run of QR codes; this
 * reads it, shows who it's from, and imports it with `action` (importTransfer bound to the pageant).
 */
export default function ImportTransfer({ action, judging }) {
  const router = useRouter();
  const fileInput = useRef(null);
  const [mode, setMode] = useState(null); // null | "file" | "scan"
  const [text, setText] = useState(null);
  const [preview, setPreview] = useState(null);
  const [problem, setProblem] = useState(null);
  const [result, setResult] = useState(null);
  const [pending, startTransition] = useTransition();

  function reset(nextMode = null) {
    setMode(nextMode);
    setText(null);
    setPreview(null);
    setProblem(null);
    if (nextMode) setResult(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  function load(raw) {
    try {
      const p = previewOf(raw);
      setText(raw);
      setPreview(p);
      setProblem(null);
    } catch (error) {
      setText(null);
      setPreview(null);
      setProblem(error instanceof TransferError ? error.message : "This doesn't look like a Scorecard transfer.");
    }
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    setResult(null);
    setText(null);
    setPreview(null);
    setProblem(null);
    if (!file) return;
    if (file.size > MAX_TRANSFER_BYTES) {
      setProblem("That file is too large to be a score transfer.");
      return;
    }
    try {
      load(await file.text());
    } catch {
      setProblem("That file couldn't be read. Try choosing it again.");
    }
  }

  function onImport() {
    if (!text) return;
    const formData = new FormData();
    formData.set("transfer", text);
    startTransition(async () => {
      let reply;
      try {
        reply = await action(null, formData);
      } catch {
        reply = { error: "The import couldn't reach the server. Check the connection and try again." };
      }
      setResult(reply ?? { error: "Something went wrong. Try again." });
      if (reply?.ok || reply?.summary) {
        setMode(null);
        setText(null);
        setPreview(null);
        if (fileInput.current) fileInput.current.value = "";
        router.refresh();
      }
    });
  }

  if (!judging) {
    return (
      <Panel title="Import scores from a tablet (no internet)">
        <p className="text-sm text-stone-600">Scores can be imported from a judge&rsquo;s tablet while judging is open.</p>
      </Panel>
    );
  }

  return (
    <Panel
      title="Import scores from a tablet (no internet)"
      description="When a judge's tablet can't connect, they can send their unsaved scores as a file or a set of QR codes from their judge home page."
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="How to import">
          <button
            type="button"
            onClick={() => {
              reset("file");
              fileInput.current?.click();
            }}
            className={mode === "file" ? PRIMARY : SECONDARY}
            aria-pressed={mode === "file"}
          >
            Choose a file
          </button>
          <button
            type="button"
            onClick={() => reset("scan")}
            className={mode === "scan" ? PRIMARY : SECONDARY}
            aria-pressed={mode === "scan"}
          >
            Scan QR codes
          </button>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={onFile}
          className="sr-only"
          tabIndex={-1}
          aria-label="Transfer file"
        />

        {mode === "scan" && !preview && (
          <ImportTransferScanner
            onComplete={(raw) => {
              load(raw);
            }}
            onCancel={() => reset(null)}
          />
        )}

        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}

        {preview && (
          <div className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3">
            <p className="text-sm text-stone-800">
              <span className="font-semibold">{preview.judgeName}</span>: {plural(preview.count, "section")} not yet
              sent, made {madeAt(preview.createdAt)}.
            </p>
            <p className="text-xs text-stone-500">
              Each section is saved only if it&rsquo;s newer than what the server already has, so importing twice is
              safe.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onImport} disabled={pending} className={PRIMARY}>
                {pending ? "Importing…" : "Import"}
              </button>
              <button type="button" onClick={() => reset(null)} disabled={pending} className={SECONDARY}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {result && !pending && <Summary result={result} />}
      </div>
    </Panel>
  );
}
