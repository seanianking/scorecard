// Shared display pieces for tabulation (ROADMAP item 3): awards, ties and drop-high/low notes.
// Server components (no client state), used by the director's Results and contestant pages and the
// contestant's own Compete page.
import Link from "next/link";
import { awardEmptyReason } from "@/lib/tabulation";
import { Badge, Panel } from "@/components/ui";

const num = (value) => Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th" */
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

/** "1st", or "1st (tie)" when the place is shared. */
export const placeLabel = (place, tied) => `${ordinal(place)}${tied ? " (tie)" : ""}`;

export const DROP_HIGH_LOW_NOTE = "Highest and lowest scores are dropped for each score with 3 or more judges.";

/** "avg of 3 (high & low dropped)" when scores were dropped for this criterion, otherwise null. */
export function droppedNote(criterion) {
  if (!criterion?.dropped) return null;
  return `avg of ${criterion.judgesScored - criterion.dropped} (high & low dropped)`;
}

/** "Overall · All divisions", "Talent · Teen, Miss" */
export function describeAward({ award, event }, divisions) {
  const names = new Map(divisions.map((d) => [d.id, d.name]));
  const scope = award.allAgeGroups
    ? "All divisions"
    : award.ageGroupIds.map((id) => names.get(id)).filter(Boolean).join(", ") || "No divisions";
  const what = award.kind === "OVERALL" ? "Overall" : event?.name ?? "Deleted category";
  return `${what} · ${scope}`;
}

/** The awards a contestant placed in: [{ award, event, winner }] in award order. */
export function awardsFor(awards, contestantId) {
  return (awards ?? []).flatMap((a) => {
    const winner = a.winners.find((w) => w.contestant.id === contestantId);
    return winner ? [{ award: a.award, event: a.event, winner }] : [];
  });
}

/** Small "Tied" badge and/or "on Talent tie-break" text for a ranked row or award winner. */
export function TieMarks({ tied, tieBrokenBy }) {
  if (!tied && !tieBrokenBy) return null;
  return (
    <>
      {tied && <Badge tone="amber">Tied</Badge>}
      {tieBrokenBy && <span className="text-xs text-stone-500">on {tieBrokenBy} tie-break</span>}
    </>
  );
}

function WinnerName({ contestant }) {
  return (
    <>
      {contestant.contestantNumber != null && <span className="mr-1.5 text-stone-400">{contestant.contestantNumber}</span>}
      {contestant.displayName || "Unnamed contestant"}
    </>
  );
}

/**
 * The Awards panel on the Results page. `canManage` (the director) adds the "Set up awards" link and
 * links each winner to the director-only contestant page; tabulators see plain names.
 */
export function AwardsPanel({ pageantId, awards, divisions, canManage = true }) {
  const setupLink = canManage ? (
    <Link href={`/manage/${pageantId}/awards`} className="inline-flex min-h-11 items-center text-sm font-medium text-plum-700 hover:underline">
      Set up awards
    </Link>
  ) : null;
  if (!awards?.length) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-stone-600">
        {canManage
          ? "No awards yet. Add High Point, Grand Supreme or Best in category titles and their winners show here."
          : "No awards have been set up."}{" "}
        {setupLink}
      </p>
    );
  }
  return (
    <Panel title="Awards" description="Worked out live from the scores, in announcement order." actions={setupLink}>
      <ol className="grid gap-5">
        {awards.map((a, i) => (
          <li key={a.award.id} className={i > 0 ? "border-t border-stone-100 pt-4" : ""}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-stone-900">{a.award.name}</h3>
              {a.provisional && <Badge tone="amber">Provisional</Badge>}
              {a.award.exclusive && <span className="text-xs text-stone-500">Skips winners of awards above</span>}
            </div>
            <p className="text-sm text-stone-500">{describeAward(a, divisions)}</p>
            {a.winners.length === 0 ? (
              <p className="mt-2 text-sm text-stone-500">
                {awardEmptyReason(a)}
              </p>
            ) : (
              <ul className="mt-2 grid gap-1">
                {a.winners.map((w) => (
                  <li key={w.contestant.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="w-20 flex-none font-semibold text-plum-800">{placeLabel(w.place, w.tied)}</span>
                    {canManage ? (
                      <Link href={`/manage/${pageantId}/contestants/${w.contestant.id}`} className="font-medium text-stone-900 hover:underline">
                        <WinnerName contestant={w.contestant} />
                      </Link>
                    ) : (
                      <span className="font-medium text-stone-900">
                        <WinnerName contestant={w.contestant} />
                      </span>
                    )}
                    <span className="tabular-nums text-stone-600">{num(w.percent)}%</span>
                    {w.tied && <Badge tone="amber">{canManage ? "Tied — you decide" : "Tied — the director decides"}</Badge>}
                    {w.tieBrokenBy && <span className="text-xs text-stone-500">Placed on {w.tieBrokenBy} tie-break</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** "1st — High Point" list for one contestant (their own page or the director's contestant page). */
export function ContestantAwards({ placements }) {
  if (!placements.length) return null;
  return (
    <ul className="grid gap-1 text-sm">
      {placements.map(({ award, winner }) => (
        <li key={award.id} className="flex flex-wrap items-center gap-x-2">
          <span className="font-semibold text-plum-800">{placeLabel(winner.place, winner.tied)}</span>
          <span className="text-stone-800">— {award.name}</span>
        </li>
      ))}
    </ul>
  );
}
