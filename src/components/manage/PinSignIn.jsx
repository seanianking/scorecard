"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ActionForm, CopyButton, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";

const buttonBase =
  "inline-flex min-h-11 items-center justify-center rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed";

/** "<origin>/join", filled in on the client so it matches whatever address the director is using. */
export function PinJoinUrl() {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <span className="flex flex-wrap items-center gap-3">
      <code className="rounded bg-stone-100 px-2 py-1 text-sm text-stone-800">{origin}/join</code>
      <CopyButton text="/join" />
    </span>
  );
}

/** Turn on / change code / turn off. */
export function PinSignInControls({ enabled, enableAction, regenerateAction, disableAction }) {
  if (!enabled) {
    return (
      <ActionForm action={enableAction}>
        <SubmitButton pendingText="Turning on…">Turn on PIN sign-in</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <div className="flex flex-wrap items-start gap-3">
      <ActionForm
        action={regenerateAction}
        showSuccess
        confirm="Change the event code? Tablets already signed in stay signed in, but nobody new can use the old code."
      >
        <SubmitButton variant="secondary" pendingText="Changing…">
          Change event code
        </SubmitButton>
      </ActionForm>
      <ActionForm
        action={disableAction}
        confirm="Turn off PIN sign-in? Tablets already signed in stay signed in, but nobody new can sign in with a PIN until you turn it back on."
      >
        <SubmitButton variant="danger" pendingText="Turning off…">
          Turn off
        </SubmitButton>
      </ActionForm>
    </div>
  );
}

/** "Unlock" for the whole pageant (no judgeId) or one judge. */
export function PinUnlockButton({ action, judgeId, label = "Unlock", variant = "secondary" }) {
  return (
    <ActionForm action={action} showSuccess>
      {judgeId && <input type="hidden" name="judgeId" value={judgeId} />}
      <SubmitButton variant={variant} pendingText="Unlocking…" className="!py-1 text-xs">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

/** "482913" -> "482 913" so it's easy to read out. */
const spaced = (pin) => `${pin.slice(0, 3)} ${pin.slice(3)}`;

/** The one time a PIN is shown. It lives only in this component's memory. */
function PinShown({ pin, name, note, onDone }) {
  return (
    <div role="status" className="mt-3 rounded-lg border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
      <p className="text-base">
        Give this PIN to <span className="font-semibold">{name}</span>:{" "}
        <span className="whitespace-nowrap font-mono text-2xl font-bold tracking-widest">{spaced(pin)}</span>
      </p>
      <p className="mt-1 text-sm">It won&rsquo;t be shown again.{note ? ` ${note}` : ""}</p>
      <button
        type="button"
        onClick={onDone}
        className={`${buttonBase} mt-3 bg-emerald-700 text-white hover:bg-emerald-800`}
      >
        Done
      </button>
    </div>
  );
}

/**
 * Runs an action that may return { ok, pin, judgeName } and keeps the result until "Done".
 * Returns [shown, error, pending, submit, done].
 */
function usePinAction(action, { confirm, onSuccess } = {}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [dismissed, setDismissed] = useState(null);
  const [, startTransition] = useTransition();
  useEffect(() => {
    if (state?.ok) onSuccess?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new result arrives
  }, [state]);
  const current = state && state !== dismissed ? state : null;
  function submit(e) {
    e.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const formData = new FormData(e.currentTarget);
    startTransition(() => formAction(formData));
  }
  return {
    shown: current?.ok && current.pin ? current : null,
    error: current?.error ?? null,
    pending,
    submit,
    done: () => setDismissed(state),
  };
}

export function PinAddJudge({ action, disabledReason }) {
  const formRef = useRef(null);
  const { shown, error, pending, submit, done } = usePinAction(action, { onSuccess: () => formRef.current?.reset() });
  return (
    <div>
      <form ref={formRef} onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="Judge's name" className="min-w-48 flex-1">
          <Input name="name" required maxLength={100} autoComplete="off" disabled={Boolean(disabledReason)} />
        </Field>
        <button
          type="submit"
          disabled={pending || Boolean(disabledReason)}
          className={`${buttonBase} bg-plum-700 text-white hover:bg-plum-800 disabled:bg-plum-400`}
        >
          {pending ? "Adding…" : "Add judge"}
        </button>
      </form>
      {disabledReason && <p className="mt-2 text-sm text-stone-500">{disabledReason}</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {shown && <PinShown pin={shown.pin} name={shown.judgeName} onDone={done} />}
    </div>
  );
}

export function PinReset({ action, name }) {
  const { shown, error, pending, submit, done } = usePinAction(action, {
    confirm: `Give ${name} a new PIN? Their old PIN stops working and their tablet will be signed out, so they'll need to sign in again with the new one.`,
  });
  return (
    <div className="min-w-0 flex-1">
      <form onSubmit={submit}>
        <button
          type="submit"
          disabled={pending}
          className={`${buttonBase} border border-stone-300 bg-white !px-2.5 !py-1 text-xs text-stone-800 hover:bg-stone-50 disabled:text-stone-400`}
        >
          {pending ? "Resetting…" : "Reset PIN"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {shown && (
        <PinShown pin={shown.pin} name={shown.judgeName} note="Their tablet has been signed out." onDone={done} />
      )}
    </div>
  );
}
