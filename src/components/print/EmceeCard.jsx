// One emcee card (ROADMAP item 7): read top to bottom under stage lights, lowest place first and the
// winner last. Cards come from emceeCards() in src/lib/output.js.

/**
 * winnerLabel: when true, first-place lines say "Winner" instead of "1st place" (division cards, and
 * awards with a single place).
 */
export function EmceeCard({ card, winnerLabel = false }) {
  const winners = card.lines.filter((l) => l.place === 1);
  const others = card.lines.filter((l) => l.place !== 1);
  const tiedWin = winners.length > 1;

  return (
    <section className="print-avoid-break mb-6 rounded-lg border-2 border-stone-800 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl leading-tight text-stone-900">{card.title}</h2>
          {card.subtitle && <p className="mt-1 text-lg text-stone-600">{card.subtitle}</p>}
        </div>
        {card.provisional && (
          <span className="rounded border-2 border-amber-500 bg-amber-50 px-3 py-1 text-base font-bold tracking-wide text-amber-900">
            PROVISIONAL
          </span>
        )}
      </div>

      {card.empty || card.lines.length === 0 ? (
        <p className="mt-5 text-2xl text-stone-700">Nothing to announce — {card.emptyReason ?? "No one scored yet."}</p>
      ) : (
        <ol className="mt-5 grid gap-3">
          {others.map((line) => (
            <Line key={`${line.place}-${line.contestant.id}`} line={line} label={`${line.placeLabel} place${line.tied ? " (tie)" : ""}`} />
          ))}
          {winners.length > 0 && (
            <li className="mt-2 list-none text-lg italic text-stone-600">
              {tiedWin ? `And your ${card.title} winners, tied for first, are…` : `And your ${card.title} winner is…`}
            </li>
          )}
          {winners.map((line) => (
            <Line
              key={`1-${line.contestant.id}`}
              line={line}
              winner
              label={`${winnerLabel ? "Winner" : "1st place"}${line.tied ? " (tie)" : ""}`}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function Line({ line, label, winner = false }) {
  return (
    <li
      className={`list-none ${
        winner ? "rounded-md border-2 border-plum-700 bg-plum-50 px-4 py-3 print:bg-white" : "border-b border-stone-200 pb-2"
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className={`${winner ? "text-2xl font-bold text-plum-900" : "text-xl font-semibold text-stone-600"} min-w-[9rem]`}>
          {label}
        </span>
        <span className={winner ? "text-4xl font-bold text-stone-900" : "text-3xl font-semibold text-stone-900"}>{line.label}</span>
      </div>
      {line.note && <p className="mt-1 text-sm text-stone-500">{line.note}</p>}
    </li>
  );
}
