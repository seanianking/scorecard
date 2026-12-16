import { requireDirector } from "@/lib/access";
import { loadResults } from "@/lib/results";
import { EMCEE_PLACES_DEFAULT, EMCEE_PLACES_MAX, emceeCards } from "@/lib/output";
import { PrintHeader, PrintToolbar } from "@/components/print/PrintChrome";
import { EmceeCard } from "@/components/print/EmceeCard";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Emcee cards" };

/** ?places=N is untrusted: a whole number from 1 to EMCEE_PLACES_MAX, else the default. */
function parsePlaces(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !/^\s*\d{1,3}\s*$/.test(value)) return EMCEE_PLACES_DEFAULT;
  return Math.min(EMCEE_PLACES_MAX, Math.max(1, Number.parseInt(value, 10)));
}

export default async function EmceeCardsPage({ params, searchParams }) {
  const { id } = await params;
  const { pageant } = await requireDirector(id);
  const places = parsePlaces((await searchParams)?.places);
  const { divisions, groups, optionalStandings, awards, rows } = await loadResults(id);
  const cards = emceeCards({ divisions, groups, optionalStandings, awards, places, rows });
  const awardPlaces = new Map(awards.map((a) => [`award-${a.award.id}`, a.award.places]));

  return (
    <div>
      <PrintToolbar backHref={`/manage/${id}/output`}>
        <form method="get" className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-stone-700">
            Places to read for each division
            <input
              type="number"
              name="places"
              min={1}
              max={EMCEE_PLACES_MAX}
              step={1}
              defaultValue={places}
              className="min-h-11 w-20 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-plum-500 focus:outline-none focus:ring-2 focus:ring-plum-200"
            />
          </label>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50"
          >
            Update
          </button>
        </form>
      </PrintToolbar>

      <PrintHeader
        pageant={pageant}
        title="Emcee cards"
        subtitle={`Top ${places} per division and optional event; awards show their own places`}
      />

      {cards.length === 0 ? (
        <EmptyState title="No cards to print yet">
          Cards appear once contestants are registered in a division or awards are set up.
        </EmptyState>
      ) : (
        <>
          <p className="mb-4 text-sm text-stone-600 print:hidden">
            Each card lists the lowest place first so the winner is read last. Cards marked PROVISIONAL still have
            missing scores.
          </p>
          {cards.map((card) => (
            <EmceeCard
              key={card.key}
              card={card}
              winnerLabel={card.kind === "DIVISION" || (card.kind === "AWARD" && awardPlaces.get(card.key) === 1)}
            />
          ))}
        </>
      )}
    </div>
  );
}
