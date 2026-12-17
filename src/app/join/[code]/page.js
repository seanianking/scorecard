import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { formatEventCode, normalizeEventCode } from "@/lib/pin";
import { pinSignIn } from "@/app/actions/pin";
import { PinSignInForm } from "@/components/join/JoinForms";
import { AccountLink, EventNotFound, JoinShell } from "@/components/join/JoinShell";
import { ButtonLink, EmptyState } from "@/components/ui";

export const metadata = { title: "Judge sign-in", robots: { index: false } };

export default async function JoinEventPage({ params }) {
  const { code: raw } = await params;
  const code = normalizeEventCode(raw);
  const pageant = code
    ? await db.pageant.findFirst({
        where: { eventCode: code, status: { not: "COMPLETE" } },
        select: { id: true, name: true, eventCode: true },
      })
    : null;
  if (!pageant) return <EventNotFound />;

  // Only judges who sign in with a PIN (no email account) are listed.
  const [judges, user] = await Promise.all([
    db.judge.findMany({
      where: { pageantId: pageant.id, pinHash: { not: null }, user: { email: null } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, userId: true, user: { select: { name: true } } },
    }),
    getCurrentUser(),
  ]);
  const signedInAs = user ? judges.find((j) => j.userId === user.id) : null;

  return (
    <JoinShell>
      <p className="text-sm font-semibold uppercase tracking-wider text-plum-700">
        Judge sign-in · {formatEventCode(pageant.eventCode)}
      </p>
      <h1 className="mt-1 font-display text-3xl text-stone-900">{pageant.name}</h1>

      {signedInAs && (
        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-emerald-900">
            This tablet is signed in as <span className="font-semibold">{signedInAs.user.name}</span>.
          </p>
          <ButtonLink href={`/judge/${pageant.id}`} className="mt-3 min-h-14 w-full text-base">
            Continue to judging
          </ButtonLink>
          <p className="mt-3 text-sm text-emerald-900">Not you? Choose your name below and sign in.</p>
        </div>
      )}

      <div className="mt-6 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        {judges.length ? (
          <PinSignInForm
            action={pinSignIn.bind(null, pageant.eventCode)}
            judges={judges.map((j) => ({ id: j.id, name: j.user.name }))}
          />
        ) : (
          <EmptyState title="No judges here yet">Ask your director to add you as a judge with a PIN.</EmptyState>
        )}
      </div>
      <AccountLink />
    </JoinShell>
  );
}
