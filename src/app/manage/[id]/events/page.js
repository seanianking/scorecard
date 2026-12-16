import Link from "next/link";
import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { rowControls } from "@/lib/controls";
import { loadCategories } from "@/lib/sheet-store";
import { setupChecks } from "@/lib/setup-checks";
import { COMPULSORY, OPTIONAL } from "@/lib/sheet";
import { defaultScaleOf, roundTo, scaleOf, scaleProblems, shortScale } from "@/lib/scales";
import { QUICK_COMMENT_LIMIT, QUICK_COMMENT_MAX_LENGTH } from "@/lib/quick-comments";
import {
  addCriterion,
  addEvent,
  applyDefaultScale,
  deleteCriterion,
  deleteEvent,
  saveCategoryComments,
  saveChecklist,
  updateCriterion,
  updateDefaultScale,
  updateEvent,
} from "@/app/actions/setup";
import {
  AddCategory,
  AddCriterion,
  CategoryCard,
  CategoryDetailsForm,
  CriterionRow,
  DefaultScaleForm,
} from "@/components/manage/CategoryEditors";
import { CHECKLIST_LIMIT, CHECKLIST_MAX_LENGTH, CRITERIA_LIMIT } from "@/components/manage/CategoryLimits";
import ListEditor from "@/components/manage/ListEditor";
import { ItemControls } from "@/components/manage/SetupEditors";
import { Badge, EmptyState, Notice, Panel } from "@/components/ui";

export const metadata = { title: "Categories" };

// With only a few categories, show them all open; otherwise only the ones that need attention.
const OPEN_ALL_UP_TO = 3;

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function summaryLine(event, divisions) {
  const parts = [];
  if (event.kind === COMPULSORY) parts.push(`${roundTo(event.weight, 2)}%`);
  if (event.criteria.length === 0) parts.push("No score");
  else if (event.criteria.length === 1) parts.push(shortScale(scaleOf(event.criteria[0])));
  else parts.push(plural(event.criteria.length, "sub-score"));
  if (event.allAgeGroups) parts.push("All divisions");
  else {
    const count = event.ageGroupIds.filter((id) => divisions.some((d) => d.id === id)).length;
    parts.push(count ? plural(count, "division") : "No divisions");
  }
  if (event.checklist.length) parts.push(plural(event.checklist.length, "checklist item"));
  parts.push(plural(event.comments.length, "comment"));
  return parts.join(" · ");
}

function needsAttention(event) {
  return (
    event.criteria.length === 0 ||
    event.criteria.some((c) => scaleProblems(scaleOf(c)).length > 0) ||
    (event.kind === COMPULSORY && event.weight <= 0) ||
    (!event.allAgeGroups && event.ageGroupIds.length === 0)
  );
}

export default async function CategoriesPage({ params }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const [events, divisions, scoreCounts] = await Promise.all([
    loadCategories(id),
    db.ageGroup.findMany({
      where: { pageantId: id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
    db.score.groupBy({
      by: ["criterionId"],
      where: { criterion: { event: { pageantId: id } } },
      _count: { _all: true },
    }),
  ]);
  const scoresFor = new Map(scoreCounts.map((r) => [r.criterionId, r._count._all]));
  const { errors, warnings, totalWeight } = setupChecks({ events, divisions });
  const defaultScale = defaultScaleOf(pageant);
  const compulsory = events.filter((e) => e.kind === COMPULSORY);
  const optional = events.filter((e) => e.kind === OPTIONAL);
  const weightsOk = Math.abs(totalWeight - 100) <= 0.01;

  const renderCard = (event, index, list) => {
    const isCompulsory = event.kind === COMPULSORY;
    const multiple = event.criteria.length > 1;
    const flagged = needsAttention(event);
    return (
      <CategoryCard
        key={event.id}
        title={event.name}
        summary={summaryLine(event, divisions)}
        flagged={flagged}
        defaultOpen={flagged || events.length <= OPEN_ALL_UP_TO}
      >
        <CategoryDetailsForm event={event} divisions={divisions} update={updateEvent.bind(null, id, event.id)} />

        <section className="grid gap-1">
          <h3 className="font-semibold text-stone-800">{multiple ? "Scores" : "Score"}</h3>
          <p className="text-sm text-stone-500">
            {multiple
              ? "Judges give each sub-score. They're combined using their weights, then the category counts for its share of the total."
              : "Judges give one score in this range. Add sub-scores if you want judges to score parts of it separately."}
          </p>
          {event.criteria.length ? (
            <div className="divide-y divide-stone-100">
              {event.criteria.map((c, ci) => {
                const controls = multiple
                  ? rowControls(
                      id,
                      "criterion",
                      event.criteria,
                      ci,
                      deleteCriterion,
                      `Delete “${c.name}” and every score given for it?`,
                    )
                  : null;
                return (
                  <CriterionRow
                    key={c.id}
                    criterion={c}
                    showWeight={multiple}
                    scoreCount={scoresFor.get(c.id) ?? 0}
                    update={updateCriterion.bind(null, id, c.id)}
                    controls={controls}
                  />
                );
              })}
            </div>
          ) : (
            <p className="py-2 text-sm text-amber-800">No score yet, so judges can't score this. Add one below.</p>
          )}
          {event.criteria.length < CRITERIA_LIMIT && (
            <div className="mt-2 rounded-lg bg-stone-50 p-4">
              <AddCriterion action={addCriterion.bind(null, id, event.id)} />
            </div>
          )}
        </section>

        <ListEditor
          action={saveChecklist.bind(null, id, event.id)}
          items={event.checklist.map((item) => ({ id: item.id, label: item.label }))}
          label="Required checklist"
          hint="Things the judge ticks off, such as stage marks hit."
          addLabel="Add checklist item"
          placeholder="e.g. Stopped at 1st X"
          maxLength={CHECKLIST_MAX_LENGTH}
          maxItems={CHECKLIST_LIMIT}
        />

        <ListEditor
          action={saveCategoryComments.bind(null, id, event.id)}
          items={event.comments.map((c) => ({ id: c.id, label: c.text }))}
          label="Canned comments"
          hint="Judges can add these to their comment for this category from the quick-add dropdown, along with your general quick comments."
          addLabel="Add comment"
          placeholder="e.g. Great energy"
          maxLength={QUICK_COMMENT_MAX_LENGTH}
          maxItems={QUICK_COMMENT_LIMIT}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
          <span className="text-sm text-stone-500">
            {isCompulsory ? "Order on the judges' sheet" : "Order in the list"}
          </span>
          <ItemControls
            {...rowControls(
              id,
              "event",
              list,
              index,
              deleteEvent,
              `Delete “${event.name}”? Scores already entered for it will be deleted, along with any award for it.${
                isCompulsory ? "" : " Contestants who entered it will be taken off it."
              }`,
            )}
            removeLabel={isCompulsory ? "Delete category" : "Delete optional event"}
          />
        </div>
      </CategoryCard>
    );
  };

  return (
    <div className="grid gap-6">
      {errors.length > 0 && (
        <Notice tone="red">
          <p className="font-medium">Fix {errors.length === 1 ? "this" : "these"} before judging can start:</p>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="amber">
          <p className="font-medium">Worth checking:</p>
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}

      <Panel
        title="Default score range"
        description="New categories and optional events start with this range. Judges can score anywhere from min to max, in steps of the step."
      >
        <DefaultScaleForm
          scale={defaultScale}
          save={updateDefaultScale.bind(null, id)}
          apply={applyDefaultScale.bind(null, id)}
          categoryCount={events.length}
        />
      </Panel>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">Categories</h2>
            <p className="text-sm text-stone-500">
              What judges score for the overall title. Each category&apos;s weight is its share of the total.
            </p>
          </div>
          {compulsory.length > 0 && <Badge tone={weightsOk ? "green" : "amber"}>Weights total {totalWeight}%</Badge>}
        </div>
        {compulsory.length === 0 && <EmptyState title="No categories yet">Add your first category below.</EmptyState>}
        {compulsory.map((e, i) => renderCard(e, i, compulsory))}
        <Panel>
          <AddCategory action={addEvent.bind(null, id, COMPULSORY)} compulsory />
        </Panel>
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">Optional events</h2>
          <p className="text-sm text-stone-500">
            Contestants choose these when they register. They&apos;re scored and ranked separately and don&apos;t count
            toward the overall total.
          </p>
        </div>
        {optional.length === 0 && <EmptyState title="No optional events">Add one below, such as Talent or Photogenic.</EmptyState>}
        {optional.map((e, i) => renderCard(e, i, optional))}
        <Panel>
          <AddCategory action={addEvent.bind(null, id, OPTIONAL)} />
        </Panel>
      </section>

      <p className="text-sm text-stone-500">
        General quick comments, offered in every category, are on the{" "}
        <Link href={`/manage/${id}/comments`} className="font-medium text-plum-700 underline">
          Quick comments
        </Link>{" "}
        tab.
      </p>
    </div>
  );
}
