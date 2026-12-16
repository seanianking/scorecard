"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import LocalTime from "@/components/manage/AuditLogTime";

/** True while the director is typing or has a dialog open, so a refresh doesn't get in their way. */
function busy() {
  const el = document.activeElement;
  if (el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.tagName === "SELECT")) return true;
  return Boolean(document.querySelector("dialog[open]"));
}

/**
 * Reloads the page's data every `intervalMs` while the tab is visible, and straight away when the
 * tab comes back into view. Shows when the data was last loaded (`updatedAt`, an ISO string).
 */
export default function ScoringAutoRefresh({ updatedAt, enabled = true, intervalMs = 10_000 }) {
  const router = useRouter();

  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !busy()) router.refresh();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible" && !busy()) router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, intervalMs, router]);

  return (
    <p className="text-sm text-stone-500" aria-live="off">
      Updated <LocalTime value={updatedAt} format="time" />
      {enabled ? " · refreshes every 10 seconds" : ""}
    </p>
  );
}
