"use client";

// Saves the judge's score sheet on the tablet first, then sends it to the server (ROADMAP must-have:
// offline first). See src/lib/sheet-sync.js for the queue format.
//
// - Every change is written to localStorage synchronously, so closing the tab or losing power right
//   after a tap can't lose it.
// - Sending runs in the background: shortly after each change, when the connection comes back, when
//   the page becomes visible again, and on a retry timer with backoff. iPad Safari has no Background
//   Sync, so this only runs while a judging page is open.
// - It uses fetch to a JSON route rather than a server action, so a slow request can time out and
//   doesn't hold up the app's navigation, and the last changes can still go out as the page closes.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearQueued,
  MAX_BATCH,
  mergeQueued,
  readQueue,
  reconcileParked,
  retryDelay,
  toEntry,
  toSection,
  writeQueued,
} from "@/lib/sheet-sync";

const SEND_DELAY_MS = 800; // batches a burst of taps or typing into one request
const REQUEST_TIMEOUT_MS = 15000;
const KEEPALIVE_LIMIT_BYTES = 60000; // browsers cap keepalive bodies at 64 KB

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A map-backed stand-in when localStorage is unavailable (changes then only live in memory). */
function memoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

/**
 * The sending half, shared by the score sheet and the judge's contestant list (which sends anything
 * left over from a sheet that was closed before it finished syncing).
 *
 * onResult(result, sentEntry) is called for each section the server answers for.
 */
export function useSyncEngine({ pageantId, prefix, parkedPrefix, knownKeys, enabled = true, serverNow, onResult, onResponse }) {
  const [status, setStatus] = useState({ state: "saved", pending: 0 });
  // How far this tablet's clock is from the server's. Versions are stamped in server time so a tablet
  // whose clock is wrong can't win (or lose) "last write wins" against another device.
  const clockOffset = useRef(null);
  if (clockOffset.current === null) clockOffset.current = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
  const now = useCallback(() => Date.now() + clockOffset.current, []);
  const store = useRef(null);
  // Kept apart from the store: setting a property on localStorage would save it as an item ("false").
  const inMemory = useRef(false);
  const parkResult = useRef({ parked: 0, restored: 0 });
  const inFlight = useRef(false);
  const again = useRef(false);
  const failures = useRef(0);
  const timer = useRef(null);
  const rejected = useRef(new Map()); // key -> version the server refused; not resent until edited
  const onResultRef = useRef(onResult);
  const onResponseRef = useRef(onResponse);
  const url = `/api/judge/${pageantId}/sync`;

  useEffect(() => {
    onResultRef.current = onResult;
    onResponseRef.current = onResponse;
  });

  const getStore = useCallback(() => {
    if (!store.current) {
      const local = storage();
      try {
        // Probe: Safari in some private modes throws on write.
        local?.setItem(`${prefix}__probe`, "1");
        local?.removeItem(`${prefix}__probe`);
        store.current = local ?? memoryStorage();
        inMemory.current = !local;
      } catch {
        store.current = memoryStorage();
        inMemory.current = true;
      }
      // Before anything is sent: set aside queued sections that aren't on this judge's sheet any
      // more (kept, never deleted), and bring back any that are on it again.
      if (parkedPrefix && knownKeys) {
        try {
          parkResult.current = reconcileParked(store.current, prefix, parkedPrefix, knownKeys);
        } catch {
          // Storage refused the move; the entries stay queued and the server will refuse them.
        }
      }
    }
    return store.current;
  }, [prefix]);

  /** Sections the server refused that are still on this tablet unchanged (others are forgotten). */
  const refusedCount = useCallback(() => {
    const queued = readQueue(getStore(), prefix);
    for (const [key, version] of rejected.current) {
      if (queued.get(key)?.version !== version) rejected.current.delete(key);
    }
    return rejected.current.size;
  }, [getStore, prefix]);

  const pendingEntries = useCallback(
    () => [...readQueue(getStore(), prefix)].filter(([key, entry]) => rejected.current.get(key) !== entry.version),
    [getStore, prefix],
  );

  const flush = useCallback(
    async ({ keepalive = false } = {}) => {
      clearTimeout(timer.current);
      if (!enabled) return;
      if (inFlight.current) {
        again.current = true;
        return;
      }
      let pending = pendingEntries();
      const refused = refusedCount();
      if (!pending.length) {
        setStatus(
          refused
            ? { state: "error", pending: refused, message: "Some changes couldn't be saved. Check the highlighted sections." }
            : inMemory.current
              ? { state: "storage", pending: 0 }
              : { state: "saved", pending: 0 },
        );
        return;
      }
      let batch = pending.slice(0, MAX_BATCH);
      let body = JSON.stringify({ entries: batch.map(([, e]) => e) });
      if (keepalive) {
        while (batch.length > 1 && body.length > KEEPALIVE_LIMIT_BYTES) {
          batch = batch.slice(0, Math.ceil(batch.length / 2));
          body = JSON.stringify({ entries: batch.map(([, e]) => e) });
        }
        if (body.length > KEEPALIVE_LIMIT_BYTES) return; // too big to send while closing; it stays queued
      }

      inFlight.current = true;
      setStatus({ state: "saving", pending: pending.length });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let retryIn = null;
      const sentAt = Date.now();
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal,
          keepalive,
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        const remaining = () => pendingEntries().length;
        if (res.status === 401) {
          const loginHref = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          setStatus({ state: "signed-out", pending: remaining(), loginHref });
          retryIn = 30000;
          return;
        }
        if (res.status === 409 && (data?.status === "closed" || data?.status === "submitted")) {
          setStatus({ state: data.status, pending: remaining() });
          retryIn = 60000;
          return;
        }
        if (!res.ok || data?.status !== "ok" || !Array.isArray(data.results)) {
          throw new Error(data?.message ?? `The server couldn't save (${res.status}).`);
        }
        if (Number.isFinite(data.now)) clockOffset.current = data.now - (sentAt + Date.now()) / 2;
        onResponseRef.current?.(data);
        const sent = new Map(batch);
        for (const result of data.results) {
          const entry = sent.get(result.key);
          if (!entry) continue;
          if (result.outcome === "saved" || result.outcome === "stale") {
            clearQueued(getStore(), prefix, result.key, entry.version);
            rejected.current.delete(result.key);
          } else if (result.outcome === "rejected") {
            rejected.current.set(result.key, entry.version);
          }
          onResultRef.current?.(result, entry);
        }
        failures.current = 0;
        pending = pendingEntries();
        if (pending.length) {
          retryIn = 0; // more to send
        } else {
          const refused = refusedCount();
          setStatus(
            refused
              ? { state: "error", pending: refused, message: "Some changes couldn't be saved. Check the highlighted sections." }
              : inMemory.current
                ? { state: "storage", pending: 0 }
                : { state: "saved", pending: 0 },
          );
        }
      } catch (error) {
        failures.current += 1;
        const offline = navigator.onLine === false || error?.name === "AbortError" || error instanceof TypeError;
        setStatus({
          state: offline ? "offline" : "error",
          pending: pendingEntries().length,
          message: offline ? undefined : `${error?.message ?? "Couldn't reach the server."} Retrying automatically.`,
        });
        retryIn = retryDelay(failures.current);
      } finally {
        clearTimeout(timeout);
        inFlight.current = false;
        if (again.current) {
          again.current = false;
          retryIn = retryIn === null ? 0 : Math.min(retryIn, SEND_DELAY_MS);
        }
        if (retryIn !== null) timer.current = setTimeout(() => flush(), retryIn);
      }
    },
    [enabled, getStore, pendingEntries, prefix, refusedCount, url],
  );

  /** Queues one section and schedules a send. Returns false if it could only be kept in memory. */
  const queue = useCallback(
    (key, entry) => {
      const s = getStore();
      try {
        writeQueued(s, prefix, entry);
      } catch {
        // Storage full or blocked: keep it in memory so it's still sent while the page is open.
        // Carry over anything already queued so it isn't lost with the switch.
        const fallback = memoryStorage();
        for (const [, queued] of readQueue(s, prefix)) writeQueued(fallback, prefix, queued);
        store.current = fallback;
        inMemory.current = true;
        writeQueued(store.current, prefix, entry);
      }
      rejected.current.delete(key);
      setStatus((s0) => (s0.state === "saved" || s0.state === "storage" ? { state: "waiting", pending: 1 } : s0));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(), SEND_DELAY_MS);
      return !inMemory.current;
    },
    [flush, getStore, prefix],
  );

  useEffect(() => {
    if (!enabled) return;
    const sendNow = () => flush();
    const onVisibility = () => (document.visibilityState === "hidden" ? flush({ keepalive: true }) : flush());
    const onPageHide = () => flush({ keepalive: true });
    const onBeforeUnload = (e) => {
      if (pendingEntries().length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("online", sendNow);
    window.addEventListener("focus", sendNow);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    // A slow heartbeat in case none of the events above fire (some tablets never report "online").
    const heartbeat = setInterval(() => {
      if (!inFlight.current && pendingEntries().length) flush();
    }, 30000);
    flush();
    return () => {
      window.removeEventListener("online", sendNow);
      window.removeEventListener("focus", sendNow);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(heartbeat);
      clearTimeout(timer.current);
    };
  }, [enabled, flush, pendingEntries]);

  return { status, queue, flush, getStore, now, parkResult, rejectedKeys: rejected };
}

/**
 * Sheet state plus syncing. `initialSections` comes from the server (sectionKey -> section with
 * version). Unsynced sections on this tablet are merged in after the first render.
 */
export function useSheetSync({ pageantId, prefix, parkedPrefix, initialSections, knownKeys, roster, serverNow, enabled = true }) {
  const [sections, setSections] = useState(() => new Map(Object.entries(initialSections)));
  const [problems, setProblems] = useState(() => new Map());
  const [notice, setNotice] = useState(null);
  const [outdated, setOutdated] = useState(false);
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;

  const setProblem = useCallback((key, message) => {
    setProblems((current) => {
      if ((current.get(key) ?? null) === (message ?? null)) return current;
      const next = new Map(current);
      if (message) next.set(key, message);
      else next.delete(key);
      return next;
    });
  }, []);

  const engineRef = useRef(null);

  const onResult = useCallback(
    (result, sentEntry) => {
      if (result.outcome === "rejected") {
        setProblem(result.key, result.reason);
        return;
      }
      setProblem(result.key, null);
      if (result.outcome === "stale" && result.server) {
        // Another device saved a newer version of this section.
        const local = sectionsRef.current.get(result.key);
        if (!local || local.version === sentEntry.version) {
          // Nothing changed here since this copy was sent: show the newer version.
          setSections((m) => new Map(m).set(result.key, result.server));
          setNotice("Some scores were changed on another device. This sheet now shows the latest.");
        } else {
          // The judge kept editing here after this copy was sent. That edit is the latest, so send it
          // again with a version newer than the server's.
          const version = Math.max(local.version, result.server.version + 1);
          const bumped = { ...local, version };
          setSections((m) => new Map(m).set(result.key, bumped));
          engineRef.current?.queue(result.key, toEntry(sentEntry.contestantId, sentEntry.eventId, bumped, version));
        }
      }
    },
    [setProblem],
  );

  // The server says when contestants or categories changed since this sheet loaded.
  const onResponse = useCallback((data) => {
    if (roster && data.roster && data.roster !== roster) setOutdated(true);
  }, [roster]);

  const engine = useSyncEngine({ pageantId, prefix, parkedPrefix, knownKeys, enabled, serverNow, onResult, onResponse });
  engineRef.current = engine;

  // Merge unsynced changes saved on this tablet (localStorage isn't available during server rendering).
  useEffect(() => {
    const store = engine.getStore();
    const { parked, restored } = engine.parkResult.current;
    const queued = readQueue(store, prefix);
    const { merged, settled } = mergeQueued(new Map(Object.entries(initialSections)), queued);
    for (const key of settled) clearQueued(store, prefix, key, queued.get(key).version);
    if (queued.size > settled.length) setSections(merged);
    if (parked) {
      setNotice(
        `${parked} unsent change${parked === 1 ? " is" : "s are"} for contestants or categories that are no longer on your sheet. ${parked === 1 ? "It's" : "They're"} kept on this tablet and will be sent if the director puts ${parked === 1 ? "it" : "them"} back on your sheet.`,
      );
    } else if (restored) {
      setNotice(`${restored} change${restored === 1 ? "" : "s"} kept on this tablet ${restored === 1 ? "is" : "are"} back on your sheet and will be sent now.`);
    }

    // Run once per sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback(
    (key, entry) => {
      setSections((m) => new Map(m).set(key, toSection(entry)));
      setProblem(key, null);
      engine.queue(key, entry);
    },
    [engine, setProblem],
  );

  return {
    sections,
    problems,
    notice,
    outdated,
    dismissNotice: () => setNotice(null),
    status: engine.status,
    now: engine.now,
    save,
    // Where the queue really lives (localStorage, or memory when storage is blocked or full), for the
    // no-internet transfer.
    getStore: engine.getStore,
  };
}
