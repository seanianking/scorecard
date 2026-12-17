import { db } from "@/lib/db";
import { requireDirector } from "@/lib/access";
import { removeTabulator } from "@/app/actions/staff";
import { LocalTime, RemoveButton } from "@/components/manage/PeopleEditors";
import { EmptyState, Panel } from "@/components/ui";

/**
 * The director's list of tabulators on the Contestants & judges tab. Tabulators are added with a
 * Tabulator invite link; this panel lists and removes them.
 */
export default async function TabulatorsPanel({ pageantId }) {
  await requireDirector(pageantId);
  const tabulators = await db.tabulator.findMany({
    where: { pageantId },
    orderBy: { createdAt: "asc" },
    select: { id: true, createdAt: true, user: { select: { name: true, email: true } } },
  });

  return (
    <Panel
      title="Tabulators"
      description="Helpers who can watch live scoring, see results and awards, print, export spreadsheets and read the change log. They can't change setup, people, scores or results."
    >
      <p className="mb-4 text-sm text-stone-600">
        To add a tabulator, create a Tabulator invite link above and send it to them. They&rsquo;ll need to sign in
        with an email account.
      </p>
      {tabulators.length === 0 ? (
        <EmptyState title="No tabulators yet" />
      ) : (
        <ul className="divide-y divide-stone-100 border-t border-stone-100">
          {tabulators.map((t) => {
            const name = t.user?.name || t.user?.email || "Unnamed tabulator";
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-stone-900">{name}</p>
                  <p className="text-sm text-stone-500">
                    {t.user?.email && <>{t.user.email} · </>}
                    Added <LocalTime value={t.createdAt.toISOString()} />
                  </p>
                </div>
                <RemoveButton
                  action={removeTabulator.bind(null, pageantId, t.id)}
                  confirm={`Remove ${name} as a tabulator? They'll lose access to this pageant straight away. This is recorded in the change log.`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
