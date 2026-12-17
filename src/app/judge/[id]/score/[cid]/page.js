import { notFound } from "next/navigation";
import { requireJudge } from "@/lib/access";
import { loadJudgeSheet } from "@/lib/sheet-store";
import { parkedPrefix, queuePrefix } from "@/lib/sheet-sync";
import JudgeSheet from "@/components/judge/JudgeSheet";
import TransferKeyStore from "@/components/judge/TransferKeyStore";
import { ensureTransferKey } from "@/lib/transfer-store";

export const metadata = { title: "Score sheet" };

const LOCKED_MESSAGE = {
  SETUP:
    "The pageant is still being set up. You can look around, but scores can't be entered until judging starts.",
  REGISTRATION:
    "Contestants are still registering. You can preview the sheet, but scores can't be entered until judging starts.",
  COMPLETE: "Judging is complete, so scores are locked.",
};

const SUBMITTED_MESSAGE =
  "You've submitted your scores, so they're locked. Ask the director if something needs changing.";

// The judge's whole score sheet for the pageant. Moving between contestants and categories happens in
// the browser (JudgeSheet), so the sheet keeps working if the connection drops after it has loaded.
export default async function ScorePage({ params, searchParams }) {
  const { id, cid } = await params;
  const { event } = await searchParams;
  const { user, judge, pageant } = await requireJudge(id);

  const [sheet, transferKey] = await Promise.all([
    loadJudgeSheet({ judge, pageant }),
    ensureTransferKey(judge.id),
  ]);
  if (!sheet.contestants.some((c) => c.id === cid)) notFound();
  const submitted = Boolean(sheet.judge?.submittedAt);
  const locked = pageant.status !== "JUDGING" || submitted;
  const lockedMessage =
    pageant.status === "JUDGING" && submitted
      ? SUBMITTED_MESSAGE
      : LOCKED_MESSAGE[pageant.status];

  return (
    <>
      <TransferKeyStore
        userId={user.id}
        judgeId={judge.id}
        transferKey={transferKey}
      />
      <JudgeSheet
        pageant={{ id: pageant.id, name: pageant.name }}
        judgeName={user.name}
        userId={user.id}
        judgeId={judge.id}
        transferKey={transferKey}
        storagePrefix={queuePrefix(user.id, judge.id)}
        parkedPrefix={parkedPrefix(user.id, judge.id)}
        divisions={sheet.divisions}
        events={sheet.events}
        generalComments={sheet.generalComments}
        contestants={sheet.contestants}
        initialSections={sheet.sections}
        roster={sheet.roster}
        serverNow={Date.now()}
        initialContestantId={cid}
        initialScope={typeof event === "string" ? event : "all"}
        locked={locked}
        lockedMessage={lockedMessage}
      />
    </>
  );
}
