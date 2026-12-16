"use client";

// The judge's save indicator. Always visible, so a judge knows whether their scores have reached the
// server or are only on this tablet (ROADMAP offline pitfalls: show an "unsynced" badge).

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function describeSync(status) {
  const n = status.pending;
  switch (status.state) {
    case "saved":
      return { tone: "green", text: "✓ All changes saved" };
    case "saving":
      return { tone: "neutral", text: "Saving…" };
    case "waiting":
      return { tone: "neutral", text: `${plural(n, "change")} waiting to save` };
    case "offline":
      return {
        tone: "amber",
        text: `Offline · ${plural(n, "change")} saved on this tablet`,
        detail: "They'll be sent automatically when the connection comes back. Keep this page open.",
      };
    case "signed-out":
      return {
        tone: "red",
        text: `Signed out · ${plural(n, "change")} not sent`,
        detail: "Your changes are safe on this tablet. Sign in again to send them.",
        href: status.loginHref,
        action: "Sign in",
      };
    case "closed":
      return {
        tone: "red",
        text: `Judging is closed · ${plural(n, "change")} not sent`,
        detail: "These changes are still on this tablet. Ask the director to reopen judging.",
      };
    case "submitted":
      return {
        tone: "red",
        text: `Scores submitted · ${plural(n, "change")} not sent`,
        detail: "You've already submitted your scores. Ask the director to reopen them to send these changes.",
      };
    case "storage":
      return {
        tone: "red",
        text: "Can't keep changes on this tablet",
        detail: "This browser won't let the sheet store changes (private browsing?). They're only saved while you're online.",
      };
    default:
      return {
        tone: "red",
        text: `Couldn't save · ${plural(n, "change")} on this tablet`,
        detail: status.message ?? "Retrying automatically.",
      };
  }
}

const TONES = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-800",
  neutral: "border-stone-200 bg-white text-stone-600",
  amber: "border-amber-300 bg-amber-50 text-amber-900",
  red: "border-red-300 bg-red-50 text-red-800",
};

export default function SyncStatus({ status }) {
  const { tone, text, detail, href, action } = describeSync(status);
  return (
    <div role="status" aria-live="polite" className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-1.5 text-sm ${TONES[tone]}`}>
      <div>
        <p className="font-medium">{text}</p>
        {detail && <p className="text-xs opacity-80">{detail}</p>}
      </div>
      {href && (
        <a href={href} target="_blank" rel="noopener" className="ml-auto rounded-md bg-white/70 px-3 py-2 font-medium underline">
          {action}
        </a>
      )}
    </div>
  );
}
