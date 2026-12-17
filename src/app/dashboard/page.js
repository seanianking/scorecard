import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccountUser } from "@/lib/auth";
import { formatDate } from "@/lib/age";
import { Badge, ButtonLink, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/ui";

export const metadata = { title: "Dashboard" };

function PageantRow({ href, pageant, extra }) {
  return (
    <li>
      <Link
        href={href}
        className="flex flex-col gap-1 rounded-lg px-3 py-3 hover:bg-stone-50 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <p className="font-medium text-stone-900">{pageant.name}</p>
          <p className="text-sm text-stone-500">
            {[formatDate(pageant.eventDate), pageant.location].filter(Boolean).join(" · ") || "No date set"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {extra}
          <StatusBadge status={pageant.status} />
        </div>
      </Link>
    </li>
  );
}

export default async function Dashboard() {
  const user = await requireAccountUser("/dashboard");
  const [directing, competing, judging, tabulating] = await Promise.all([
    db.pageant.findMany({
      where: { directorId: user.id },
      orderBy: { createdAt: "desc" },
      // Contestants who finished registering (directors' walk-ins included), not invites still in progress.
      include: { _count: { select: { contestants: { where: { registeredAt: { not: null } } }, judges: true } } },
    }),
    db.contestant.findMany({
      where: { userId: user.id },
      include: { pageant: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.judge.findMany({ where: { userId: user.id }, include: { pageant: true }, orderBy: { createdAt: "desc" } }),
    db.tabulator.findMany({ where: { userId: user.id }, include: { pageant: true }, orderBy: { createdAt: "desc" } }),
  ]);

  // One card per pageant, listing the contestants this account holds in it (newest pageant first).
  const byPageant = new Map();
  for (const c of competing) {
    if (!byPageant.has(c.pageantId)) byPageant.set(c.pageantId, { pageant: c.pageant, entries: [] });
    byPageant.get(c.pageantId).entries.push(c);
  }
  const competingPageants = [...byPageant.values()].sort((a, b) => b.pageant.createdAt - a.pageant.createdAt);

  return (
    <div>
      <PageHeader
        title={`Hello, ${user.name.trim().split(/\s+/)[0] || "there"}`}
        subtitle="Your pageants, by role. New pageants start from a template with divisions and weighted categories ready to edit."
        actions={<ButtonLink href="/manage/new">New pageant</ButtonLink>}
      />
      <div className="grid gap-6">
        <Panel title="Directing" description="Pageants you run.">
          {directing.length ? (
            <ul className="-mx-3 divide-y divide-stone-100">
              {directing.map((p) => (
                <PageantRow
                  key={p.id}
                  href={`/manage/${p.id}`}
                  pageant={p}
                  extra={
                    <span className="text-xs text-stone-500">
                      {p._count.contestants} registered · {p._count.judges}{" "}
                      {p._count.judges === 1 ? "judge" : "judges"}
                    </span>
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState title="You aren't directing any pageants yet.">
              <Link href="/manage/new" className="text-plum-700 hover:underline">
                Create your first pageant
              </Link>
            </EmptyState>
          )}
        </Panel>

        {competingPageants.length > 0 && (
          <Panel title="Competing" description="Pageants you're registering contestants in, yourself or your children.">
            <ul className="-mx-3 divide-y divide-stone-100">
              {competingPageants.map(({ pageant, entries }) => (
                <PageantRow
                  key={pageant.id}
                  href={`/compete/${pageant.id}`}
                  pageant={pageant}
                  extra={
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {entries.map((c) => (
                        <Badge key={c.id} tone={c.registeredAt ? "neutral" : "amber"}>
                          {c.displayName || "New entry"}
                          {!c.registeredAt && " (not registered yet)"}
                        </Badge>
                      ))}
                    </span>
                  }
                />
              ))}
            </ul>
          </Panel>
        )}

        {judging.length > 0 && (
          <Panel
            title="Judging"
            description="Pageants you've been invited to judge. The score sheet keeps working on your tablet if the connection drops."
          >
            <ul className="-mx-3 divide-y divide-stone-100">
              {judging.map((j) => (
                <PageantRow key={j.id} href={`/judge/${j.pageantId}`} pageant={j.pageant} />
              ))}
            </ul>
          </Panel>
        )}

        {tabulating.length > 0 && (
          <Panel
            title="Tabulating"
            description="Pageants you help tabulate: watch scoring, see results, print and export. You can't change anything."
          >
            <ul className="-mx-3 divide-y divide-stone-100">
              {tabulating.map((t) => (
                <PageantRow key={t.id} href={`/manage/${t.pageantId}/scoring`} pageant={t.pageant} />
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
