import { requireJudge } from "@/lib/access";
import { formatDate } from "@/lib/age";
import { unlockCodeHash } from "@/lib/transfer";
import { LockButton, LockModeProvider } from "@/components/judge/LockMode";

export default async function JudgeLayout({ children, params }) {
  const { id } = await params;
  const { user, judge, pageant } = await requireJudge(id);
  // Only a hash of the director's tablet unlock code goes to the tablet, never the code itself.
  const unlockHash = pageant.tabletUnlockCode ? unlockCodeHash(pageant.tabletUnlockCode, pageant.id) : null;
  return (
    <LockModeProvider pageantId={pageant.id} judgeId={judge.id} userId={user.id} unlockHash={unlockHash}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-plum-700">Judging</p>
          <h1 className="font-display text-3xl text-stone-900">{pageant.name}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {[formatDate(pageant.eventDate), pageant.location].filter(Boolean).join(" · ")}
          </p>
        </div>
        <LockButton />
      </div>
      {children}
    </LockModeProvider>
  );
}
