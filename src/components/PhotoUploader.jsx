"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import ContestantPhoto from "@/components/ContestantPhoto";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp";

// Consent fields; the same names as src/lib/holder.js FIELD (kept literal so this stays a leaf module).
const CONSENT_FIELD = "consent_PHOTO_JUDGING";
const RELATION_FIELD = "holderRelation";

/**
 * Photo upload with a preview. Pass `consent` (account holders only, ROADMAP item 12) to ask for
 * consent to the photo being used for judging before an upload:
 *   { text, agreed, askRelation, relation }
 * `agreed`: a current agreement is on record, so nothing is asked. `askRelation`: also ask who's
 * filling this in (before the registration form is first saved), with `relation` pre-selected.
 * Without `consent` it behaves as it always has (the director's pages).
 */
export default function PhotoUploader({ uploadAction, removeAction, url, name, hint, disabled = false, consent = null }) {
  const [uploadState, upload, uploading] = useActionState(uploadAction, null);
  const [removeState, remove, removing] = useActionState(removeAction, null);
  const [, startTransition] = useTransition();
  const [clientError, setClientError] = useState(null);
  const [last, setLast] = useState(null); // which action ran most recently, so stale errors don't linger
  const inputRef = useRef(null);
  const [agreed, setAgreed] = useState(false);
  const [relation, setRelation] = useState(consent?.relation ?? "");
  const askConsent = Boolean(consent && !consent.agreed);
  const busy = uploading || removing;
  const error = clientError ?? (last === "upload" ? uploadState?.error : last === "remove" ? removeState?.error : null);

  function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file after an error
    setClientError(null);
    if (!file) return;
    if (!ACCEPT.split(",").includes(file.type)) {
      setClientError("Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setClientError("That photo is too large. The limit is 10 MB.");
      return;
    }
    const fd = new FormData();
    fd.append("photo", file);
    if (askConsent) fd.append(CONSENT_FIELD, agreed ? "yes" : "");
    if (consent?.askRelation) fd.append(RELATION_FIELD, relation);
    setLast("upload");
    startTransition(() => upload(fd));
  }

  const uploader = (
    <div className="flex flex-wrap items-center gap-5">
      <div className={busy ? "animate-pulse" : ""}>
        <ContestantPhoto url={url} name={name} size="lg" />
      </div>
      <div className="flex flex-col gap-2">
        {!disabled && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (askConsent && consent.askRelation && !relation) {
                  setClientError("First choose who's filling this in.");
                  return;
                }
                if (askConsent && !agreed) {
                  setClientError("First tick the box to agree to the photo being used for judging.");
                  return;
                }
                setClientError(null);
                inputRef.current?.click();
              }}
              className="inline-flex min-h-11 items-center rounded-md bg-plum-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-plum-800 disabled:bg-plum-400"
            >
              {uploading ? "Uploading…" : url ? "Replace photo" : "Upload photo"}
            </button>
            {url && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm("Remove this photo?")) return;
                  setClientError(null);
                  setLast("remove");
                  startTransition(() => remove(new FormData()));
                }}
                className="inline-flex min-h-11 items-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:text-stone-400"
              >
                {removing ? "Removing…" : "Remove"}
              </button>
            )}
            <input ref={inputRef} type="file" name="photo" accept={ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-label="Choose photo" />
          </div>
        )}
        {hint && <p className="max-w-xs text-xs text-stone-500">{hint}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </div>
  );
  if (!consent || disabled) return uploader;

  return (
    <div className="grid gap-4">
      {askConsent ? (
        <div className="grid gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
          {consent.askRelation && (
            <fieldset className="grid gap-1">
              <legend className="text-sm font-medium text-stone-700">Who's filling this in?</legend>
              {[
                ["PARENT_GUARDIAN", "I'm their parent or legal guardian"],
                ["SELF", "I'm the contestant, 18 or older"],
              ].map(([value, label]) => (
                <label key={value} className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-stone-700">
                  <input
                    type="radio"
                    name="photoHolderRelation"
                    value={value}
                    checked={relation === value}
                    onChange={() => setRelation(value)}
                    className="h-5 w-5 flex-none accent-plum-700"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          <p className="text-sm text-stone-700">{consent.text}</p>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-stone-800">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="h-5 w-5 flex-none rounded border-stone-300 accent-plum-700"
            />
            I agree to the photo being used for judging
          </label>
        </div>
      ) : (
        <p className="text-xs text-stone-500">You've agreed to this photo being used for judging.</p>
      )}
      {uploader}
    </div>
  );
}
