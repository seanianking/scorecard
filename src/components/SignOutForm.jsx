"use client";

// The header's Sign out button. Also forgets any judge transfer keys kept on this device (ROADMAP item
// 10), so the next person to sign in on a shared tablet can't sign offline transfers as the last judge.
// Unsent scores stay: they belong to the judge and are still sent when that judge signs in again.

const TRANSFER_KEY_PREFIX = "scorecard:transfer-key:";

function forgetTransferKeys() {
  try {
    for (const name of Object.keys(window.localStorage)) {
      if (name.startsWith(TRANSFER_KEY_PREFIX)) window.localStorage.removeItem(name);
    }
  } catch {
    // Storage blocked: nothing was kept.
  }
}

export default function SignOutForm({ action }) {
  return (
    <form action={action} onSubmit={forgetTransferKeys}>
      <button className="text-stone-600 hover:text-stone-900">Sign out</button>
    </form>
  );
}
