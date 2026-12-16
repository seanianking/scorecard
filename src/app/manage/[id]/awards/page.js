import Link from "next/link";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { OPTIONAL } from "@/lib/sheet";
import { parseTieBreaks } from "@/lib/tabulation";
import { addAward, deleteAward, moveAward, updateAward, updateTabulationSettings } from "@/app/actions/awards";
import { AwardEditor, AwardForm } from "@/components/manage/AwardForm";
import { describeAward, describeTieBreaks } from "@/components/manage/AwardSummary";
import { ItemControls } from "@/components/manage/SetupEditors";
import TieBreakEditor from "@/components/manage/TieBreakEditor";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Awards" };

export default async function AwardsPage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const [eventRows, divisions, awardRows] = await Promise.all([
    db.event.findMany({
      where: { pageantId: id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, kind: true },
    }),
    db.ageGroup.findMany({
      where: { pageantId: id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
    db.award.findMany({
      where: { pageantId: id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: { ageGroups: { select: { ageGroupId: true } } },
    }),
  ]);
  // Categories first, then optional events, each in setup order.
  const events = [...eventRows.filter((e) => e.kind !== OPTIONAL), ...eventRows.filter((e) => e.kind === OPTIONAL)];
  const awards = awardRows.map(({ ageGroups, ...a }) => ({ ...a, ageGroupIds: ageGroups.map((g) => g.ageGroupId) }));
  const tieBreakIds = parseTieBreaks(pageant.tieBreakEventIds).filter((eid) => events.some((e) => e.id === eid));
  const locked = pageant.status === "COMPLETE";
  const lookups = { events, divisions };

  return (
    <div className="grid gap-6">
      {locked ? (
        <Notice>
          Judging is complete, so results are locked and these settings can&rsquo;t be changed. To change them, move the
          pageant back to Judging on the{" "}
          <Link href={`/manage/${id}`} className="font-medium underline">
            Overview
          </Link>{" "}
          tab first (that clears the sign-off and hides published results).
        </Notice>
      ) : (
        pageant.status === "JUDGING" && (
          <Notice tone="amber">
            Judging is under way. Changes here apply to results straight away and are recorded in the change log.
          </Notice>
        )
      )}

      <Panel
        title="How results are worked out"
        description="These apply to every ranking and award on the Results tab."
      >
        {locked ? (
          <ul className="grid gap-1 text-sm text-stone-700">
            <li>
              Drop each contestant&rsquo;s highest and lowest score:{" "}
              <span className="font-medium">{pageant.dropHighLow ? "On" : "Off"}</span>
            </li>
            <li>{describeTieBreaks(tieBreakIds, events)}</li>
          </ul>
        ) : (
          <TieBreakEditor
            action={updateTabulationSettings.bind(null, id)}
            dropHighLow={pageant.dropHighLow}
            events={events}
            selected={tieBreakIds}
          />
        )}
      </Panel>

      <Panel
        title="Awards"
        description="The titles you announce, worked out in this order. Each one shows its winners on the Results tab."
      >
        {awards.length === 0 ? (
          <EmptyState title="No awards yet">
            {locked
              ? "No awards were set up for this pageant."
              : "Common ones are High Point (overall, all divisions), Grand Supreme (overall, skipping earlier winners) and Best Talent (category)."}
          </EmptyState>
        ) : (
          <ol className="divide-y divide-stone-100">
            {awards.map((award, index) => (
              <li key={award.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
                      <span className="text-plum-700">{index + 1}.</span>
                      {award.name}
                      <Badge tone={award.kind === "OVERALL" ? "plum" : "neutral"}>
                        {award.kind === "OVERALL" ? "Overall" : "Category"}
                      </Badge>
                    </p>
                    <p className="text-sm text-stone-500">{describeAward(award, lookups, { plain: true })}</p>
                  </div>
                  {!locked && (
                    <ItemControls
                      moveUp={moveAward.bind(null, id, award.id, "up")}
                      moveDown={moveAward.bind(null, id, award.id, "down")}
                      remove={deleteAward.bind(null, id, award.id)}
                      confirmText={`Delete the award “${award.name}”?`}
                      isFirst={index === 0}
                      isLast={index === awards.length - 1}
                    />
                  )}
                </div>
                {!locked && (
                  <AwardEditor
                    action={updateAward.bind(null, id, award.id)}
                    award={award}
                    events={events}
                    divisions={divisions}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {!locked && (
        <Panel title="Add an award">
          <AwardForm
            action={addAward.bind(null, id)}
            events={events}
            divisions={divisions}
            submitLabel="Add award"
            resetOnSuccess
          />
        </Panel>
      )}

      <p className="text-sm text-stone-500">
        See the winners on the{" "}
        <Link href={`/manage/${id}/results`} className="font-medium text-plum-700 underline">
          Results
        </Link>{" "}
        tab.
      </p>
    </div>
  );
}
