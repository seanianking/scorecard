"use client";

// Judge lock mode (ROADMAP item 9). Keeps the tablet on this pageant's judging pages until a PIN is
// entered, so a stray tap or swipe can't take the judge away from the score sheet. Scoring, moving
// between contestants and the transfer page keep working, and so does syncing.
//
// This guards against accidents, not against someone determined: the real lock on an iPad is Guided
// Access. The lock PIN is kept on the tablet only as a salted hash (src/lib/lock-mode.js), and the
// director's tablet unlock code reaches the tablet only as a hash.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { currentUnlockHash } from "@/app/actions/tablet";
import {
  LOCK_MAX_TRIES,
  allowedWhileLocked,
  LOCK_PIN_MAX,
  LOCK_PIN_MIN,
  blockedFor,
  checkUnlock,
  createLockRecord,
  isLockPin,
  lockStorageKey,
  parseLockRecord,
  recordFailure,
  staysInJudging,
} from "@/lib/lock-mode";

const LockContext = createContext(null);

const LEAVE_MESSAGE = "Unlock the tablet to leave judging";
const GUIDED_ACCESS =
  "For a full lock on an iPad, also turn on Guided Access (Settings → Accessibility → Guided Access), then triple-click the side or Home button while judging.";

function readRecord(key) {
  try {
    return parseLockRecord(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeRecord(key, record) {
  try {
    if (record) window.localStorage.setItem(key, JSON.stringify(record));
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function enterFullscreen() {
  const el = document.documentElement;
  const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
  if (!request) return;
  try {
    const result = request.call(el);
    if (result?.catch) result.catch(() => {});
  } catch {
    // Not allowed here (iPad Safari mostly lacks it); the lock works without it.
  }
}

function exitFullscreen() {
  const active = document.fullscreenElement ?? document.webkitFullscreenElement;
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  if (!active || !exit) return;
  try {
    const result = exit.call(document);
    if (result?.catch) result.catch(() => {});
  } catch {
    // ignore
  }
}

/** Wraps the judge pages. Renders the Locked pill, the PIN pads and the "can't leave" toast. */
export function LockModeProvider({ pageantId, judgeId, userId, unlockHash: initialUnlockHash, children }) {
  // The layout's hash is from when the tablet last loaded a page; moving between judging pages doesn't
  // reload the layout, so the unlock pad asks the server for the current one when it can.
  const [unlockHash, setUnlockHash] = useState(initialUnlockHash);
  useEffect(() => setUnlockHash(initialUnlockHash), [initialUnlockHash]);
  const refreshUnlockHash = useCallback(() => {
    currentUnlockHash(pageantId)
      .then((hash) => {
        if (hash !== undefined) setUnlockHash(hash);
      })
      .catch(() => {}); // offline: keep the one we have
  }, [pageantId]);
  const storageKey = lockStorageKey(userId, judgeId);
  const [record, setRecord] = useState(null);
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState(null); // "lock" | "unlock" | null
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const pathname = usePathname();
  const locked = Boolean(record);

  // The last judging page we were on, to go back to when a swipe or Back tries to leave.
  const lastPlace = useRef(null);
  const rememberPlace = useCallback(() => {
    if (staysInJudging(window.location.href, pageantId, window.location.origin)) {
      lastPlace.current = { url: window.location.href, state: window.history.state };
    }
  }, [pageantId]);
  useEffect(rememberPlace, [rememberPlace, pathname]);

  const showToast = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Reloading stays locked; another tab locking or unlocking is picked up too.
  useEffect(() => {
    setRecord(readRecord(storageKey));
    setReady(true);
    const onStorage = (e) => {
      if (e.key === null || e.key === storageKey) setRecord(readRecord(storageKey));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  useEffect(() => {
    if (!locked) return;
    const root = document.documentElement;
    root.dataset.locked = "1";
    rememberPlace();

    // Links that leave this pageant's judging pages do nothing while locked.
    const onClick = (e) => {
      rememberPlace();
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!link) return;
      if (link.hasAttribute("download") || /^(blob|data):/i.test(link.href)) return; // saving a file
      if (allowedWhileLocked(link.href, pageantId, window.location.origin, { newTab: link.target === "_blank" })) return;
      e.preventDefault();
      e.stopPropagation();
      showToast(LEAVE_MESSAGE);
    };

    // Back / forward / an edge swipe out of judging: stay put. Runs before the router's own listener.
    const onPopState = (e) => {
      if (staysInJudging(window.location.href, pageantId, window.location.origin)) {
        rememberPlace();
        return;
      }
      const place = lastPlace.current;
      if (!place) return;
      e.stopImmediatePropagation();
      window.history.pushState(place.state, "", place.url);
      showToast(LEAVE_MESSAGE);
    };

    const onBeforeUnload = (e) => {
      if (root.dataset.reloading) return; // the sheet reloading itself on purpose (see JudgeSheet)
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      delete root.dataset.locked;
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [locked, pageantId, rememberPlace, showToast]);

  const lock = useCallback(
    (pin) => {
      const next = createLockRecord(pin);
      if (!writeRecord(storageKey, next)) {
        return "This tablet couldn't save the lock (private browsing or storage full), so it isn't locked.";
      }
      setRecord(next);
      setDialog(null);
      enterFullscreen();
      return null;
    },
    [storageKey],
  );

  /** Returns { ok } or { error, blockedUntil }. */
  const tryUnlock = useCallback(
    (input) => {
      const current = readRecord(storageKey) ?? record;
      if (!current) {
        setRecord(null);
        setDialog(null);
        return { ok: true };
      }
      if (blockedFor(current)) return { error: "blocked", record: current };
      if (checkUnlock(input, current, { unlockHash, pageantId })) {
        writeRecord(storageKey, null);
        setRecord(null);
        setDialog(null);
        exitFullscreen();
        return { ok: true };
      }
      const next = recordFailure(current);
      writeRecord(storageKey, next);
      setRecord(next);
      return { error: "wrong", record: next };
    },
    [storageKey, record, unlockHash, pageantId],
  );

  const context = { ready, locked, openLock: () => setDialog("lock") };

  return (
    <LockContext.Provider value={context}>
      {children}

      {locked && dialog !== "unlock" && (
        <div
          className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full border border-stone-300 bg-white/95 py-1.5 pl-4 pr-1.5 shadow-lg backdrop-blur"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        >
          <span className="flex items-center gap-1.5 text-sm font-semibold text-stone-800">
            <LockIcon />
            Locked
          </span>
          <button
            type="button"
            onClick={() => {
              refreshUnlockHash();
              setDialog("unlock");
            }}
            className="inline-flex min-h-11 items-center rounded-full bg-stone-800 px-4 text-sm font-medium text-white hover:bg-stone-900"
          >
            Unlock
          </button>
        </div>
      )}

      {dialog === "lock" && !locked && <LockDialog onLock={lock} onClose={() => setDialog(null)} />}
      {dialog === "unlock" && locked && (
        <UnlockDialog record={record} hasCode={Boolean(unlockHash)} onTry={tryUnlock} onClose={() => setDialog(null)} />
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 top-4 z-[70] mx-auto w-fit max-w-[90vw] rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </LockContext.Provider>
  );
}

/** "Lock this tablet", for the judge header. Hidden while locked. */
export function LockButton() {
  const lockMode = useContext(LockContext);
  if (!lockMode?.ready || lockMode.locked) return null;
  return (
    <button
      type="button"
      onClick={lockMode.openLock}
      className="inline-flex min-h-11 items-center gap-2 rounded-md border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
    >
      <LockIcon />
      Lock this tablet
    </button>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
      <path
        fillRule="evenodd"
        d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

// ------------------------------------------------------------------------------------------ dialogs

/** Full-screen backdrop for the PIN pads. No long-press callout or context menu here. */
function Overlay({ labelledBy, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-stone-900/60 p-4"
      style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">{children}</div>
    </div>
  );
}

function LockDialog({ onLock, onClose }) {
  const [step, setStep] = useState("choose");
  const [first, setFirst] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);

  function submit() {
    if (step === "choose") {
      if (!isLockPin(value)) {
        setError(`Choose ${LOCK_PIN_MIN} to ${LOCK_PIN_MAX} digits.`);
        return;
      }
      setFirst(value);
      setValue("");
      setError(null);
      setStep("confirm");
      return;
    }
    if (value !== first) {
      setFirst("");
      setValue("");
      setStep("choose");
      setError("Those PINs didn't match. Choose your PIN again.");
      return;
    }
    const problem = onLock(value);
    if (problem) setError(problem);
  }

  return (
    <Overlay labelledBy="lock-title" onClose={onClose}>
      <h2 id="lock-title" className="font-display text-2xl text-stone-900">
        {step === "choose" ? "Lock this tablet" : "Type the PIN again"}
      </h2>
      {step === "choose" ? (
        <div className="mt-2 grid gap-2 text-sm text-stone-600">
          <p>
            While it&rsquo;s locked, this tablet stays on judging: you can still score, move between contestants and
            send your scores, but a stray tap or swipe can&rsquo;t take you anywhere else.
          </p>
          <p>
            Choose a {LOCK_PIN_MIN} to {LOCK_PIN_MAX} digit PIN to unlock it later. It&rsquo;s only for this tablet.
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-stone-600">So we know you&rsquo;ve got it right.</p>
      )}
      <PinPad
        key={step}
        value={value}
        onChange={(v) => {
          setValue(v);
          setError(null);
        }}
        onSubmit={submit}
        submitLabel={step === "choose" ? "Next" : "Lock"}
        canSubmit={value.length >= LOCK_PIN_MIN}
        label={step === "choose" ? "New lock PIN" : "Lock PIN again"}
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {step === "choose" && <p className="mt-4 text-xs text-stone-500">{GUIDED_ACCESS}</p>}
      <button
        type="button"
        onClick={onClose}
        className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md text-sm font-medium text-stone-600 hover:bg-stone-100"
      >
        Cancel
      </button>
    </Overlay>
  );
}

function UnlockDialog({ record, hasCode, onTry, onClose }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const waitMs = blockedFor(record, now);

  // Count down while entry is blocked.
  useEffect(() => {
    if (!waitMs) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [waitMs]);

  function submit() {
    const result = onTry(value);
    setValue("");
    setNow(Date.now());
    if (result.ok) return;
    if (result.error === "blocked" || blockedFor(result.record)) {
      setError(null);
      return;
    }
    const left = LOCK_MAX_TRIES - result.record.failures;
    setError(`That isn't right. ${left} ${left === 1 ? "try" : "tries"} left before a 30-second wait.`);
  }

  const seconds = Math.ceil(waitMs / 1000);

  return (
    <Overlay labelledBy="unlock-title" onClose={onClose}>
      <h2 id="unlock-title" className="font-display text-2xl text-stone-900">
        Unlock this tablet
      </h2>
      <p className="mt-2 text-sm text-stone-600">
        Type the lock PIN chosen when this tablet was locked{hasCode ? ", or the director's tablet unlock code" : ""}.
      </p>
      <PinPad
        value={value}
        onChange={(v) => {
          setValue(v);
          setError(null);
        }}
        onSubmit={submit}
        submitLabel="Unlock"
        canSubmit={value.length >= LOCK_PIN_MIN}
        disabled={waitMs > 0}
        label="Lock PIN"
      />
      {waitMs > 0 ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          Too many wrong tries. Try again in {seconds} second{seconds === 1 ? "" : "s"}.
        </p>
      ) : (
        error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )
      )}
      <p className="mt-4 text-sm text-stone-600">Forgot the PIN? Ask the director for the tablet unlock code.</p>
      <button
        type="button"
        onClick={onClose}
        className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md text-sm font-medium text-stone-600 hover:bg-stone-100"
      >
        Back to judging
      </button>
    </Overlay>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];

/** Dots, a numeric field (for a hardware keyboard) and large on-screen keys. */
function PinPad({ value, onChange, onSubmit, submitLabel, canSubmit, disabled = false, label }) {
  const press = (key) => {
    if (disabled) return;
    if (key === "clear") onChange("");
    else if (key === "back") onChange(value.slice(0, -1));
    else if (value.length < LOCK_PIN_MAX) onChange(value + key);
  };

  return (
    <form
      className="mt-5 grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && canSubmit) onSubmit();
      }}
    >
      <label className="sr-only" htmlFor="lock-pin">
        {label}
      </label>
      <input
        id="lock-pin"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={LOCK_PIN_MAX}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, LOCK_PIN_MAX))}
        className="min-h-14 w-full rounded-lg border border-stone-300 bg-stone-50 text-center font-mono text-3xl tracking-[0.5em] text-stone-900 disabled:opacity-50"
      />
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            disabled={disabled}
            onClick={() => press(key)}
            aria-label={key === "back" ? "Delete last digit" : key === "clear" ? "Clear" : key}
            className={`min-h-16 rounded-xl font-semibold transition-colors disabled:opacity-40 ${
              key === "clear" || key === "back"
                ? "bg-white text-base text-stone-600 hover:bg-stone-100"
                : "border border-stone-200 bg-stone-50 text-2xl text-stone-900 hover:bg-stone-100 active:bg-stone-200"
            }`}
          >
            {key === "back" ? "⌫" : key === "clear" ? "Clear" : key}
          </button>
        ))}
      </div>
      <button
        type="submit"
        disabled={disabled || !canSubmit}
        className="inline-flex min-h-14 items-center justify-center rounded-lg bg-plum-700 px-6 text-base font-semibold text-white hover:bg-plum-800 disabled:bg-plum-300"
      >
        {submitLabel}
      </button>
    </form>
  );
}
