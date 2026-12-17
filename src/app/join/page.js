import { findEvent } from "@/app/actions/pin";
import { EventCodeForm } from "@/components/join/JoinForms";
import { AccountLink, JoinShell } from "@/components/join/JoinShell";

export const metadata = { title: "Judge sign-in", robots: { index: false } };

export default function JoinPage() {
  return (
    <JoinShell>
      <p className="text-sm font-semibold uppercase tracking-wider text-plum-700">Judges</p>
      <h1 className="mt-1 font-display text-3xl text-stone-900">Enter your event code</h1>
      <p className="mt-2 text-stone-600">Your director will give you the event code and your own 6-digit PIN.</p>
      <div className="mt-6 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <EventCodeForm action={findEvent} />
      </div>
      <AccountLink />
    </JoinShell>
  );
}
