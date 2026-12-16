import { csvExport } from "@/components/output/csv-export";
import { loadResults } from "@/lib/results";
import { resultsCsv } from "@/lib/output";

export const dynamic = "force-dynamic";

/** Results CSV: one row per contestant, by division then rank. */
export function GET(_request, { params }) {
  return csvExport(params, {
    what: "results",
    subject: "Results CSV",
    build: async (pageantId) => resultsCsv(await loadResults(pageantId)),
  });
}
