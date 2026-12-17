import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { csvFilename, resultsAreFinal, toCsv } from "@/lib/output";

const isFinal = resultsAreFinal;

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * Shared GET handler for the CSV downloads on the Print & export tab. Only the pageant's director or
 * one of its tabulators may download (anyone else gets 404, as with pages, so we don't reveal which
 * pageants exist). Every download goes in the change log under the person who downloaded it, since
 * the files hold contestants' names and scores.
 *
 * `build(pageantId)` returns the CSV rows (header first). `what` names the file ("results");
 * "-provisional" is added to the filename until the results are signed off.
 */
export async function csvExport(params, { what, subject, build }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user || typeof id !== "string") return notFound();
  const pageant = await db.pageant.findUnique({ where: { id } });
  if (!pageant) return notFound();
  if (pageant.directorId !== user.id) {
    const tabulator = await db.tabulator.findUnique({
      where: { pageantId_userId: { pageantId: id, userId: user.id } },
      select: { id: true },
    });
    if (!tabulator) return notFound();
  }

  const rows = await build(id);
  const final = isFinal(pageant);
  const filename = csvFilename(pageant.name, final ? what : `${what} provisional`);
  const count = Math.max(rows.length - 1, 0);

  await audit(db, id, { id: user.id, name: user.name }, {
    action: "RESULTS_EXPORTED",
    subject,
    after: `${count} ${count === 1 ? "row" : "rows"}`,
  });

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
