"use client";

// The judge's "Submit my scores" button (ROADMAP item 4). It stays disabled while this tablet still
// has changes the server hasn't received, so a judge can't submit a sheet the server hasn't seen yet.
// (The server checks the scores itself too.)

import { useEffect, useState, useMemo } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { useSyncEngine } from "@/components/judge/useSheetSync";
import { submitScores } from "@/app/actions/judging";

const CONFIRM =
  "Once submitted, you can't change your scores unless the director reopens them. Check that this tablet shows All changes saved.";

const WAITING = {
  saving: "Sending changes from this tablet… Submit becomes available once they're saved.",
  waiting: "Sending changes from this tablet… Submit becomes available once they're saved.",
  offline: "This tablet is offline and has changes that haven't been sent. Reconnect to the internet to submit.",
  storage: "This browser can't keep changes safely. Reload the page before submitting.",
};

/**
 * @param pageantId the pageant being judged
 * @param prefix    queuePrefix(userId, judgeId), the same queue the score sheet uses
 */
export default function SubmitScores({ pageantId, prefix, parkedPrefix, knownKeys }) {
  const known = useMemo(() => (knownKeys ? new Set(knownKeys) : undefined), [knownKeys]);
  const { status } = useSyncEngine({ pageantId, prefix, parkedPrefix, knownKeys: known });
  // The status starts as "saved" before the tablet's queue has been read, so wait until it has.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // "storage" with nothing pending means this browser can't keep changes offline but has sent everything.
  const saved = ready && (status.state === "saved" || (status.state === "storage" && status.pending === 0));

  return (
    <ActionForm action={submitScores.bind(null, pageantId)} confirm={CONFIRM} className="grid gap-2">
      <SubmitButton disabled={!saved} pendingText="Submitting…" className="min-h-14 w-full px-6 text-base font-semibold sm:w-auto">
        Submit my scores
      </SubmitButton>
      {ready && !saved && (
        <p role="status" className="text-sm text-amber-800">
          {WAITING[status.state] ??
            (status.message ? `${status.message}` : "Some changes on this tablet haven't been saved yet. Submit becomes available once they are.")}
        </p>
      )}
    </ActionForm>
  );
}

/** A date and time shown in the tablet's own time zone. */
export function SubmittedTime({ iso }) {
  const [label, setLabel] = useState(null);
  useEffect(() => {
    setLabel(
      new Date(iso).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
    );
  }, [iso]);
  return <time dateTime={iso}>{label ?? new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC"}</time>;
}
