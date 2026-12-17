"use client";

import { useEffect, useRef, useState } from "react";
import { createChunkCollector } from "@/lib/transfer";

const SCAN_EVERY_MS = 150;
const MAX_SCAN_WIDTH = 1280; // larger frames are scaled down before decoding, to keep scanning quick
const MISSING_SHOWN = 24;

/** The camera error as a plain sentence, pointing at the file method where that helps. */
function cameraProblem(error) {
  const name = error?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "The camera isn't allowed for this page. Reload the page and allow camera access when asked (or in the browser's settings), or use Choose a file instead.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No camera was found on this device. Use Choose a file instead.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return "The camera is busy (another app may be using it). Close that app and try again, or use Choose a file instead.";
  }
  return "The camera couldn't be started. Use Choose a file instead.";
}

/** A short, quiet beep for each new code. Silently does nothing if audio isn't available. */
function beep(audioRef) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioRef.current ??= new Ctx();
    const ctx = audioRef.current;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
  } catch {
    // No sound is fine.
  }
}

/**
 * Scans a judge tablet's run of transfer QR codes with this device's camera. Calls onComplete(text)
 * once every code is in (the camera is stopped first). The camera is always stopped on unmount.
 */
export default function ImportTransferScanner({ onComplete, onCancel }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const collectorRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [attempt, setAttempt] = useState(0); // bump to start over
  const [problem, setProblem] = useState(null);
  const [starting, setStarting] = useState(true);
  const [progress, setProgress] = useState({ have: 0, count: 0, missing: [] });
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef(null);
  const [other, setOther] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stream = null;
    let timer = null;
    let otherTimer = null;
    let jsQR = null;
    const collector = createChunkCollector();
    collectorRef.current = collector;
    setProblem(null);
    setStarting(true);
    setProgress({ have: 0, count: 0, missing: [] });
    setOther(false);

    function stop() {
      if (timer) clearInterval(timer);
      timer = null;
      if (otherTimer) clearTimeout(otherTimer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    }

    function scanFrame() {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!jsQR || !video || !canvas || video.readyState < 2 || !video.videoWidth) return;
      const scale = Math.min(1, MAX_SCAN_WIDTH / video.videoWidth);
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, width, height);
      const code = jsQR(ctx.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" });
      if (!code?.data) return;

      const result = collector.add(code.data);
      if (result.status === "other") {
        setOther(true);
        if (otherTimer) clearTimeout(otherTimer);
        otherTimer = setTimeout(() => setOther(false), 4000);
        return;
      }
      if (result.status !== "added") return;
      beep(audioRef);
      setFlash(true);
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(false), 350);
      setProgress({ have: result.have, count: result.count, missing: collector.missing() });
      if (result.have !== result.count) return;

      stop();
      let text = null;
      try {
        text = collector.text();
      } catch {
        text = null;
      }
      if (text == null) {
        setProblem("The codes couldn't be put back together. Start over and scan them again, or use Choose a file instead.");
        return;
      }
      onCompleteRef.current?.(text);
    }

    async function start() {
      if (typeof window === "undefined" || !window.isSecureContext) {
        setStarting(false);
        setProblem(
          "The camera only works when this site is opened over HTTPS (or on localhost). Use Choose a file instead.",
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStarting(false);
        setProblem("This browser can't use the camera here. Use Choose a file instead.");
        return;
      }
      try {
        // The decoder first: if it fails to load, no camera has been opened that nothing would stop.
        const lib = await import("jsqr");
        if (cancelled) return;
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        jsQR = lib.default;
        const video = videoRef.current;
        if (video) {
          video.srcObject = media;
          await video.play().catch(() => {});
        }
        if (cancelled) return stop();
        setStarting(false);
        timer = setInterval(scanFrame, SCAN_EVERY_MS);
      } catch (error) {
        if (cancelled) return;
        setStarting(false);
        setProblem(cameraProblem(error));
      }
    }

    start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [attempt]);

  // Close the beep's audio context when the scanner goes away.
  useEffect(
    () => () => {
      clearTimeout(flashTimer.current);
      audioRef.current?.close?.().catch(() => {});
      audioRef.current = null;
    },
    [],
  );

  const { have, count, missing } = progress;
  const buttonClass =
    "inline-flex min-h-11 items-center justify-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50";

  return (
    <div className="flex flex-col gap-3">
      {problem && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {problem}
        </p>
      )}
      {/* Always mounted, so the camera stream has somewhere to go after Start over. */}
      <div className={problem ? "hidden" : "flex flex-col gap-3"}>
        <div
          className={`relative overflow-hidden rounded-lg bg-stone-900 ring-emerald-400 transition-shadow duration-300 ${flash ? "ring-8" : "ring-0"}`}
        >
          <video ref={videoRef} playsInline muted autoPlay className="block max-h-[60vh] w-full object-contain" />
          {starting && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-white">Starting the camera…</p>
          )}
          {flash && <span aria-hidden className="pointer-events-none absolute inset-0 bg-emerald-400/25" />}
        </div>
        <p role="status" aria-live="polite" className="text-sm text-stone-700">
          {count === 0 ? (
            "Point the camera at the first code on the judge's tablet."
          ) : (
            <>
              <span className="font-semibold tabular-nums">
                {have} of {count} codes
              </span>
              {missing.length > 0 && (
                <span className="text-stone-500">
                  {" "}
                  · still to scan: {missing.slice(0, MISSING_SHOWN).join(", ")}
                  {missing.length > MISSING_SHOWN ? `, and ${missing.length - MISSING_SHOWN} more` : ""}
                </span>
              )}
            </>
          )}
        </p>
        {other && (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            That code is from a different transfer — finish this one or Start over.
          </p>
        )}
      </div>
      <canvas ref={canvasRef} hidden />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className={buttonClass}>
          Start over
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={buttonClass}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
