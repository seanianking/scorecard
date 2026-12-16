// One judge's printed score sheet (ROADMAP item 7): every contestant and category on their sheet,
// with the scores and comments the server has, and a signature line. Server component.
import LocalTime from "@/components/manage/AuditLogTime";
import { describeAssignment, judgeSections } from "@/lib/assignments";
import { contestantLabel } from "@/lib/audit";
import { formatScore, scaleOf } from "@/lib/scales";
import { OPTIONAL } from "@/lib/sheet";
import { sectionKey } from "@/lib/sheet-sync";
import { PrintHeader } from "./PrintChrome";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Groups this judge's (contestant, category) pairs by contestant, in stage order, with the saved
 * section for each: [{ contestant, items: [{ event, section }] }] and the number of missing scores.
 */
export function judgeSheetBlocks(judge, events, contestants, sections) {
  const blocks = [];
  let missing = 0;
  let total = 0;
  for (const { contestant, event } of judgeSections(judge, events, contestants)) {
    const section = sections.get(sectionKey(contestant.id, event.id)) ?? { scores: {}, comment: "" };
    total += event.criteria.length;
    missing += event.criteria.filter((c) => section.scores[c.id] == null).length;
    let block = blocks.at(-1);
    if (!block || block.contestant.id !== contestant.id) {
      block = { contestant, items: [] };
      blocks.push(block);
    }
    block.items.push({ event, section });
  }
  return { blocks, missing, total };
}

/**
 * pageant, judge (loadJudges shape), number (1-based), divisions, events (all categories),
 * contestants (loadRoster, stage order), sections (loadSections for this judge), pageBreak.
 */
export function JudgeSheet({ pageant, judge, number, divisions, events, contestants, sections, pageBreak }) {
  const divisionName = new Map(divisions.map((d) => [d.id, d.name]));
  const { blocks, missing, total } = judgeSheetBlocks(judge, events, contestants, sections);
  const status = judge.submittedAt ? (
    <>
      Submitted <LocalTime value={judge.submittedAt} format="long" />
    </>
  ) : (
    "Not submitted"
  );

  return (
    <section className={`mb-10 print:mb-0 ${pageBreak ? "print-page-break" : ""}`}>
      <PrintHeader
        pageant={pageant}
        title={`Score sheet — Judge ${number}`}
        subtitle={
          <>
            {judge.name || judge.email || "Unnamed judge"} · {describeAssignment(judge, divisions, events)} · {status}
          </>
        }
      />

      {total === 0 ? (
        <p className="text-sm text-stone-600">Nothing to score: no contestants are in this judge&apos;s divisions and categories.</p>
      ) : (
        <>
          <p className={`mb-3 text-sm ${missing ? "font-semibold text-amber-800" : "text-stone-600"}`}>
            {missing
              ? `${plural(missing, "score")} missing of ${total} (shown as —).`
              : `All ${plural(total, "score")} entered.`}
          </p>
          <div className="grid gap-3">
            {blocks.map(({ contestant, items }) => (
              <article key={contestant.id} className="print-avoid-break rounded-md border border-stone-300 p-3">
                <h2 className="font-semibold text-stone-900">
                  {contestantLabel(contestant) || "Unnamed contestant"}
                  <span className="font-normal text-stone-500">
                    {" · "}
                    {contestant.ageGroupId ? divisionName.get(contestant.ageGroupId) ?? "No division" : "No division"}
                  </span>
                </h2>
                <div className="mt-2 grid gap-2">
                  {items.map(({ event, section }) => (
                    <div key={event.id} className="text-sm">
                      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        <span className="min-w-32 font-medium text-stone-800">
                          {event.name}
                          {event.kind === OPTIONAL && <span className="ml-1 text-xs font-normal text-stone-500">(optional event)</span>}
                        </span>
                        {event.criteria.length === 0 && <span className="text-stone-500">Nothing to score</span>}
                        {event.criteria.map((c) => {
                          const value = section.scores[c.id];
                          return (
                            <span key={c.id} className="whitespace-nowrap">
                              <span className="text-stone-600">{c.name}</span>{" "}
                              <span className={`font-semibold tabular-nums ${value == null ? "text-amber-800" : "text-stone-900"}`}>
                                {value == null ? "—" : formatScore(value, scaleOf(c))}
                              </span>
                              <span className="text-xs text-stone-400"> /{c.maxScore}</span>
                            </span>
                          );
                        })}
                      </div>
                      {section.comment?.trim() && (
                        <blockquote className="mt-1 border-l-2 border-plum-300 pl-3 text-stone-700 italic whitespace-pre-wrap">
                          {section.comment}
                        </blockquote>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <div className="print-avoid-break mt-8 flex flex-wrap gap-x-10 gap-y-6 text-sm text-stone-800">
        <p className="flex items-end gap-2">
          Judge signature <span className="inline-block w-64 border-b border-stone-500" aria-hidden="true">&nbsp;</span>
        </p>
        <p className="flex items-end gap-2">
          Date <span className="inline-block w-32 border-b border-stone-500" aria-hidden="true">&nbsp;</span>
        </p>
      </div>
    </section>
  );
}
