import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { formatAgeRange, formatDate } from "@/lib/age";
import { rowControls } from "@/lib/controls";
import { addAgeGroup, deleteAgeGroup, updateAgeGroup } from "@/app/actions/setup";
import { AddDivision, DivisionRow } from "@/components/manage/SetupEditors";
import { EmptyState, Panel } from "@/components/ui";

export const metadata = { title: "Divisions" };

export default async function DivisionsPage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const divisions = await db.ageGroup.findMany({
    where: { pageantId: id },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { contestants: true } } },
  });
  const usesAges = divisions.some((d) => d.minAge != null || d.maxAge != null);

  return (
    <div className="grid gap-6">
      <Panel
        title="Divisions"
        description={
          <>
            Contestants are placed in a division when they register, and are ranked within it. Ages are optional: leave
            them blank for divisions like Miss or Mrs.
            {usesAges && (
              <>
                {" "}
                Ages are checked as of{" "}
                {pageant.eventDate
                  ? formatDate(pageant.eventDate)
                  : "the day they register (set an event date on the Overview tab to fix this)"}
                , and ranges include both ends.
              </>
            )}
          </>
        }
      >
        {divisions.length ? (
          <div className="divide-y divide-stone-100">
            {divisions.map((d, i) => {
              const details = [
                formatAgeRange(d) || "Any age",
                d._count.contestants > 0
                  ? `${d._count.contestants} contestant${d._count.contestants === 1 ? "" : "s"}`
                  : "No contestants yet",
              ];
              return (
                <div key={d.id}>
                  <DivisionRow
                    division={d}
                    update={updateAgeGroup.bind(null, id, d.id)}
                    controls={rowControls(
                      id,
                      "ageGroup",
                      divisions,
                      i,
                      deleteAgeGroup,
                      `Delete the ${d.name} division? It will also be removed from any category's list of divisions.`,
                    )}
                  />
                  <p className="-mt-2 pb-3 text-xs text-stone-500">{details.join(" · ")}</p>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No divisions yet">
            Add your first division below, such as “Teen Miss, ages 13–15” or just “Miss”.
          </EmptyState>
        )}
      </Panel>
      <Panel title="Add a division" description="Leave the ages blank if anyone can enter.">
        <AddDivision action={addAgeGroup.bind(null, id)} />
      </Panel>
    </div>
  );
}
