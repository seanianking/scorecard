import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { ageOn, eligibilityDate } from "@/lib/age";
import { PHOTO_JUDGING, PHOTO_PUBLICITY, RELATION_LABELS, WAIVER, consentStatus, consentText } from "@/lib/consent";
import { STATE_LABELS, consentsByContestant, methodsUsed } from "@/lib/consent-display";
import { NO_DIVISION_NAME } from "@/lib/output";
import { PrintHeader, PrintToolbar } from "@/components/print/PrintChrome";
import LocalTime from "@/components/manage/AuditLogTime";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Consent and waivers" };

/** "Agreed", with who signed and when, for one kind. */
function ConsentCell({ state, record }) {
  return (
    <td className="px-2 py-1 align-top">
      <span className={state === "agreed" ? "" : "font-semibold"}>{STATE_LABELS[state]}</span>
      {record && state !== "none" && (
        <span className="block text-[0.85em] text-stone-600">
          {record.signedName}, <LocalTime value={record.createdAt} format="date" />
        </span>
      )}
    </td>
  );
}

// Children's personal data (names, ages, guardians, consent), so director only: tabulators can't open it.
export default async function ConsentsPrint({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);

  const [contestants, consents] = await Promise.all([
    db.contestant.findMany({
      where: { pageantId: id, registeredAt: { not: null } },
      orderBy: [{ contestantNumber: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        contestantNumber: true,
        displayName: true,
        dateOfBirth: true,
        photoKey: true,
        guardianName: true,
        holderRelation: true,
        userId: true,
        user: { select: { name: true, email: true } },
        ageGroup: { select: { name: true } },
      },
    }),
    db.consent.findMany({
      where: { contestant: { pageantId: id, registeredAt: { not: null } } },
      select: {
        id: true,
        contestantId: true,
        kind: true,
        granted: true,
        textHash: true,
        signedName: true,
        method: true,
        createdAt: true,
      },
    }),
  ]);
  const consentsOf = consentsByContestant(consents);
  const asOf = eligibilityDate(pageant);
  const waiverText = consentText(WAIVER, pageant);

  return (
    <div>
      <style>{"@media print { @page { size: landscape; } }"}</style>
      <PrintToolbar backHref={`/manage/${id}/output`} />
      <PrintHeader pageant={pageant} title="Consent and waivers" showStamp={false} />
      <p className="mb-4 text-xs text-stone-600 print:text-[8pt]">
        Contains children&rsquo;s personal details. Keep printed copies somewhere private and shred them when you no longer
        need them.
      </p>

      <section className="print-avoid-break mb-6">
        <h2 className="text-sm font-semibold text-stone-900">Registration waiver</h2>
        {waiverText ? (
          <p className="mt-1 whitespace-pre-wrap rounded border border-stone-200 p-3 text-xs text-stone-800">{waiverText}</p>
        ) : (
          <p className="mt-1 text-sm text-stone-600">This pageant has no waiver.</p>
        )}
      </section>

      {contestants.length === 0 ? (
        <EmptyState title="No registered contestants yet">This list fills in once contestants are registered.</EmptyState>
      ) : (
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-stone-400 text-stone-600">
            <tr>
              <th className="px-2 py-1 font-semibold">#</th>
              <th className="px-2 py-1 font-semibold">Name</th>
              <th className="px-2 py-1 font-semibold">Division</th>
              <th className="px-2 py-1 font-semibold">Age</th>
              <th className="px-2 py-1 font-semibold">Account holder or guardian</th>
              <th className="px-2 py-1 font-semibold">Relation</th>
              <th className="px-2 py-1 font-semibold">Waiver</th>
              <th className="px-2 py-1 font-semibold">Photo for judging</th>
              <th className="px-2 py-1 font-semibold">Photo public</th>
              <th className="px-2 py-1 font-semibold">Given</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {contestants.map((c) => {
              const status = consentStatus(consentsOf.get(c.id) ?? [], pageant, { hasPhoto: Boolean(c.photoKey) });
              const holder = c.userId ? c.user?.name || c.user?.email || "" : c.guardianName;
              const relation = c.userId
                ? RELATION_LABELS[c.holderRelation] ?? "—"
                : c.guardianName
                  ? "Parent or guardian (walk-in)"
                  : "Walk-in";
              return (
                <tr key={c.id}>
                  <td className="px-2 py-1 align-top tabular-nums">{c.contestantNumber ?? "—"}</td>
                  <td className="px-2 py-1 align-top font-medium">{c.displayName || "Unnamed contestant"}</td>
                  <td className="px-2 py-1 align-top">{c.ageGroup?.name ?? NO_DIVISION_NAME}</td>
                  <td className="px-2 py-1 align-top tabular-nums">{c.dateOfBirth ? ageOn(c.dateOfBirth, asOf) : "—"}</td>
                  <td className="px-2 py-1 align-top">{holder || "—"}</td>
                  <td className="px-2 py-1 align-top">{relation}</td>
                  <ConsentCell state={status.waiver} record={status.latest[WAIVER]} />
                  <ConsentCell state={status.photoJudging} record={status.latest[PHOTO_JUDGING]} />
                  <ConsentCell state={status.photoPublicity} record={status.latest[PHOTO_PUBLICITY]} />
                  <td className="px-2 py-1 align-top">{methodsUsed(status.latest) || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
