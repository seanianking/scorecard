import { requireStaff } from "@/lib/access";
import { formatDate } from "@/lib/age";
import Tabs from "@/components/manage/Tabs";
import { StatusBadge } from "@/components/ui";

export default async function ManageLayout({ children, params }) {
  const { id } = await params;
  // Director or tabulator. The layout only draws the header and tabs: every page under it checks
  // access itself (director-only pages call requireDirector), so loosening this exposes nothing.
  const { pageant, role } = await requireStaff(id);
  const isDirector = role === "DIRECTOR";
  const base = `/manage/${id}`;
  const tabs = isDirector
    ? [
        { href: base, label: "Overview", exact: true },
        { href: `${base}/age-groups`, label: "Divisions" },
        { href: `${base}/questions`, label: "Bio questions" },
        { href: `${base}/events`, label: "Categories" },
        { href: `${base}/comments`, label: "Quick comments" },
        { href: `${base}/people`, label: "Contestants & judges" },
        { href: `${base}/register`, label: "Register" },
        { href: `${base}/scoring`, label: "Scoring" },
        { href: `${base}/awards`, label: "Awards" },
        { href: `${base}/results`, label: "Results" },
        { href: `${base}/output`, label: "Print & export" },
        { href: `${base}/log`, label: "Change log" },
      ]
    : [
        { href: `${base}/scoring`, label: "Scoring" },
        { href: `${base}/results`, label: "Results" },
        { href: `${base}/output`, label: "Print & export" },
        { href: `${base}/log`, label: "Change log" },
      ];

  return (
    <div>
      <div className="mb-6 print:hidden">
        <p className="text-xs font-semibold uppercase tracking-wider text-plum-700">{isDirector ? "Directing" : "Tabulating"}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl text-stone-900">{pageant.name}</h1>
          <StatusBadge status={pageant.status} />
        </div>
        <p className="mt-1 text-sm text-stone-500">
          {[formatDate(pageant.eventDate), pageant.location].filter(Boolean).join(" · ") || "No date or location set"}
        </p>
      </div>
      <div className="print:hidden">
      <Tabs tabs={tabs} />
      </div>
      {children}
    </div>
  );
}
