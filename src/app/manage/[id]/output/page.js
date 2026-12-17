import { requireStaff } from "@/lib/access";
import { contestantLabel } from "@/lib/audit";
import { EMCEE_PLACES_DEFAULT, EMCEE_PLACES_MAX } from "@/lib/output";
import { loadJudges, loadRoster } from "@/lib/sheet-store";
import { resultsStamp } from "@/components/print/PrintChrome";
import { ButtonLink, EmptyState, Field, Notice, Panel, Select } from "@/components/ui";

export const metadata = { title: "Print & export" };

const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-md px-3.5 py-2 text-sm font-medium transition-colors";
const primaryClass = `${buttonClass} bg-plum-700 text-white hover:bg-plum-800`;
const secondaryClass = `${buttonClass} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50`;

export default async function OutputPage({ params }) {
  const { id } = await params;
  const { pageant, role } = await requireStaff(id);
  const isDirector = role === "DIRECTOR";
  const [judges, { contestants }] = await Promise.all([loadJudges(id), loadRoster(id)]);
  const stamp = resultsStamp(pageant);
  const base = `/manage/${id}`;
  const places = Array.from({ length: EMCEE_PLACES_MAX }, (_, i) => i + 1);

  return (
    <div className="grid gap-6">
      <p className="text-sm text-stone-600">
        Printouts open as pages. Use Print on the page, then choose Save as PDF in the print dialog if you want a PDF.
      </p>

      {stamp.final ? (
        <Notice tone="green">{stamp.text}.</Notice>
      ) : (
        <Notice tone="amber">
          {stamp.text}. Printouts and exports made now are marked provisional. Once judging is complete and{" "}
          {isDirector ? "you sign off the results" : "the director signs off the results"}, they are marked final.
        </Notice>
      )}

      <Panel
        title="Emcee cards"
        description="Cards to read on stage: each division, then its optional events, then your awards. Places are read from the lowest place up to the winner."
      >
        <form method="get" action={`${base}/print/emcee`} className="flex flex-wrap items-end gap-3">
          <Field label="Places to read per division" className="w-56">
            <Select name="places" defaultValue={String(EMCEE_PLACES_DEFAULT)}>
              {places.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <button type="submit" className={primaryClass}>
            Open emcee cards
          </button>
        </form>
      </Panel>

      <Panel
        title="Master tally sheet"
        description="Every contestant, every judge's scores and the totals, by division. Prints landscape."
      >
        <ButtonLink href={`${base}/print/tally`}>Open master tally sheet</ButtonLink>
      </Panel>

      <Panel title="Judge score sheets" description="Each judge's scores and comments, one judge per page.">
        {judges.length === 0 ? (
          <EmptyState title="No judges yet">
            {isDirector ? "Add judges on the Contestants & judges tab." : "The director hasn't added any judges yet."}
          </EmptyState>
        ) : (
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`${base}/print/judges`}>All judges</ButtonLink>
            {judges.map((judge, i) => (
              <ButtonLink
                key={judge.id}
                variant="secondary"
                href={`${base}/print/judges?judge=${encodeURIComponent(judge.id)}`}
              >
                Judge {i + 1} — {judge.name || "No name"}
              </ButtonLink>
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Contestant score sheets"
        description="What each contestant sees when results are published, but with judge numbers. One contestant per page."
      >
        {contestants.length === 0 ? (
          <EmptyState title="No registered contestants yet" />
        ) : (
          <form method="get" action={`${base}/print/contestants`} className="flex flex-wrap items-end gap-3">
            <Field label="Contestant" className="w-64">
              <Select name="contestant" defaultValue="">
                <option value="">All contestants</option>
                {contestants.map((c) => (
                  <option key={c.id} value={c.id}>
                    {contestantLabel(c) || "Unnamed contestant"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Judges' comments" className="w-48">
              <Select name="comments" defaultValue="1">
                <option value="1">Include</option>
                <option value="0">Leave out</option>
              </Select>
            </Field>
            <button type="submit" className={primaryClass}>
              Open score sheets
            </button>
          </form>
        )}
      </Panel>

      {/* Children's personal data: only the director sees this link (the page itself is director-only too). */}
      {isDirector && (
        <Panel
          title="Consent and waivers"
          description="The waiver wording, then every registered contestant with their account holder or guardian and their waiver and photo consent. Only you can open this, not tabulators."
        >
          <ButtonLink href={`${base}/print/consents`}>Open consent list</ButtonLink>
        </Panel>
      )}

      <Panel title="CSV export" description="Spreadsheet files you can open in Excel, Numbers or Google Sheets.">
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            <a href={`${base}/export/results`} download className={primaryClass}>
              Results (one row per contestant)
            </a>
            <a href={`${base}/export/scores`} download className={secondaryClass}>
              Every score (one row per judge score)
            </a>
          </div>
          <p className="text-sm text-stone-600">
            These files contain contestants&apos; names and scores, and many contestants are children. Store them somewhere
            private and share them only with people who need them. Each download is recorded in the change log.
          </p>
        </div>
      </Panel>
    </div>
  );
}
