import Link from "next/link";
import { requireJudge } from "@/lib/access";
import { ensureTransferKey } from "@/lib/transfer-store";
import TransferExport from "@/components/judge/TransferExport";
import TransferKeyStore from "@/components/judge/TransferKeyStore";
import { Panel } from "@/components/ui";

export const metadata = { title: "Send scores without internet" };

// The judge's way to hand over scores when the venue has no internet at all (ROADMAP item 10). The
// transfer key goes only to this judge's own pages: it lets the tablet sign what the judge's session
// could already send.
export default async function TransferPage({ params }) {
  const { id } = await params;
  const { user, judge } = await requireJudge(id);
  const transferKey = await ensureTransferKey(judge.id);

  return (
    <div className="grid gap-6">
      <TransferKeyStore userId={user.id} judgeId={judge.id} transferKey={transferKey} />
      <div>
        <Link href={`/judge/${id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-plum-700 hover:underline">
          ‹ Back to contestants
        </Link>
        <h2 className="font-display text-2xl text-stone-900">Send scores without internet</h2>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          If the internet is down and the director needs your scores now, hand them over from this tablet. Only the
          changes that haven't reached the server yet are included.
        </p>
      </div>

      <Panel title="Your unsent changes">
        <TransferExport pageantId={id} judgeId={judge.id} judgeName={user.name} userId={user.id} transferKey={transferKey} />
      </Panel>

      <Panel title="How it works">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>
            <span className="font-medium">QR codes:</span> tap “Show QR codes” and hold the tablet up to the director's or
            tabulator's camera. If there's more than one code, turn on Auto-play and keep it steady until they've scanned
            every one.
          </li>
          <li>
            <span className="font-medium">A file:</span> tap “Save as a file” or “Share” and send it by AirDrop (or any other
            way that works without internet).
          </li>
          <li>The director or tabulator imports it on the Scoring tab.</li>
        </ol>
        <p className="mt-3 text-sm text-stone-600">
          Your scores stay on this tablet too, and it still sends them by itself when the internet comes back. Sending the
          same scores twice is harmless: the newest change always wins. The transfer is signed by this tablet, so nobody
          can change your scores along the way.
        </p>
      </Panel>
    </div>
  );
}
