import { notFound } from "next/navigation";
import { requireDirector } from "@/lib/access";
import { loadCategories, loadJudges, loadRoster, loadSections } from "@/lib/sheet-store";
import { PrintToolbar } from "@/components/print/PrintChrome";
import { JudgeSheet } from "@/components/print/JudgeSheet";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Judge score sheets" };

// /manage/[id]/print/judges?judge=<judgeId> — one judge's sheet, or every judge's, one per page.
export default async function JudgeSheetsPrint({ params, searchParams }) {
  const { id } = await params;
  const { judge: judgeParam } = await searchParams;
  const { pageant } = await requireDirector(id);

  const [judges, events, { divisions, contestants }] = await Promise.all([loadJudges(id), loadCategories(id), loadRoster(id)]);

  // Query params are untrusted: the judge must belong to this pageant.
  let selected = judges.map((judge, i) => ({ judge, number: i + 1 }));
  if (judgeParam !== undefined && judgeParam !== "") {
    if (typeof judgeParam !== "string") notFound();
    selected = selected.filter(({ judge }) => judge.id === judgeParam);
    if (!selected.length) notFound();
  }
  const sections = await Promise.all(selected.map(({ judge }) => loadSections(judge.id, id)));

  const backHref = `/manage/${id}/output`;
  return (
    <div>
      <PrintToolbar backHref={backHref}>
        {judges.length > 1 && (
          <form method="get" className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-stone-700">
              Judge
              <select
                name="judge"
                defaultValue={selected.length === 1 && judgeParam ? judgeParam : ""}
                className="min-h-11 rounded-md border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Every judge</option>
                {judges.map((j, i) => (
                  <option key={j.id} value={j.id}>
                    Judge {i + 1} — {j.name || j.email || "Unnamed judge"}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              Show
            </button>
          </form>
        )}
      </PrintToolbar>

      {selected.length === 0 ? (
        <EmptyState title="No judges yet">Invite judges on the Contestants &amp; judges tab to print their score sheets.</EmptyState>
      ) : (
        selected.map(({ judge, number }, i) => (
          <JudgeSheet
            key={judge.id}
            pageant={pageant}
            judge={judge}
            number={number}
            divisions={divisions}
            events={events}
            contestants={contestants}
            sections={sections[i]}
            pageBreak={i < selected.length - 1}
          />
        ))
      )}
    </div>
  );
}
