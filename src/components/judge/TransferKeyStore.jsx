"use client";

// Keeps this judge's transfer key on the tablet (ROADMAP item 10), so the tablet can still sign a
// transfer when the venue's internet is down and no page can load. Render it on any judge page that
// loads while online; judges always open their home page first.

import { useEffect } from "react";

export function transferKeyName(userId, judgeId) {
  return `scorecard:transfer-key:${userId}:${judgeId}`;
}

/** Saves the key (when given) and returns the one stored on this tablet, or null. */
export function rememberTransferKey(userId, judgeId, transferKey) {
  try {
    const name = transferKeyName(userId, judgeId);
    if (transferKey) {
      if (window.localStorage.getItem(name) !== transferKey) window.localStorage.setItem(name, transferKey);
      return transferKey;
    }
    return window.localStorage.getItem(name);
  } catch {
    // Storage blocked (private browsing): the key only lives in the page while it's open.
    return transferKey || null;
  }
}

export default function TransferKeyStore({ userId, judgeId, transferKey }) {
  useEffect(() => {
    if (transferKey) rememberTransferKey(userId, judgeId, transferKey);
  }, [userId, judgeId, transferKey]);
  return null;
}
