"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";

const bigInput =
  "min-h-14 w-full rounded-lg border border-stone-300 bg-white px-4 py-3 text-center text-2xl font-semibold tracking-[0.2em] text-stone-900 placeholder:text-stone-300 focus:border-plum-500 focus:outline-none focus:ring-2 focus:ring-plum-200";

/** "Enter your event code" on /join. */
export function EventCodeForm({ action }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-base font-medium text-stone-700">Event code</span>
        <input
          name="code"
          required
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          placeholder="ABC-123"
          className={`${bigInput} uppercase`}
        />
      </label>
      <SubmitButton pendingText="Finding your event…" className="min-h-14 text-base">
        Continue
      </SubmitButton>
    </ActionForm>
  );
}

/**
 * Pick your name and type your PIN on /join/[code].
 * judges: [{ id, name }]
 */
export function PinSignInForm({ action, judges }) {
  const [judgeId, setJudgeId] = useState("");
  return (
    <ActionForm action={action} className="flex flex-col gap-5">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-base font-medium text-stone-700">Who are you?</legend>
        {judges.map((j) => (
          <label
            key={j.id}
            className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-lg transition-colors ${
              judgeId === j.id
                ? "border-plum-600 bg-plum-50 text-plum-900 ring-2 ring-plum-200"
                : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
            }`}
          >
            <input
              type="radio"
              name="judgeId"
              value={j.id}
              checked={judgeId === j.id}
              onChange={() => setJudgeId(j.id)}
              required
              className="h-5 w-5 flex-none accent-plum-700"
            />
            {j.name}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-2">
        <span className="text-base font-medium text-stone-700">Your 6-digit PIN</span>
        <input
          name="pin"
          type="password"
          required
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="one-time-code"
          title="6 digits"
          className={bigInput}
        />
      </label>
      <SubmitButton pendingText="Signing in…" className="min-h-14 text-base">
        Sign in
      </SubmitButton>
    </ActionForm>
  );
}
