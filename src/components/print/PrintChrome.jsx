// Shared pieces for printable pages (ROADMAP item 7). Browsers' "Save as PDF" in the print dialog is
// how directors get PDFs, so every printout is an ordinary page with print styles.
import Link from "next/link";
import { formatDate } from "@/lib/age";
import { resultsAreFinal } from "@/lib/output";
import LocalTime from "@/components/manage/AuditLogTime";
import { PrintButton } from "./PrintButton";

/**
 * Screen-only bar above a printout: Back link and Print button, plus optional extra controls
 * (for example a form to choose how many places). Hidden when printing.
 */
export function PrintToolbar({ backHref, backLabel = "Back to Print & export", children }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 print:hidden">
      <Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-medium text-plum-800 hover:underline">
        ← {backLabel}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        {children}
        <PrintButton />
      </div>
    </div>
  );
}

/** "Final, signed off by Dana Director on 16 Dec 2026" or a provisional warning. */
export function resultsStamp(pageant) {
  if (resultsAreFinal(pageant)) {
    // Real timestamps are shown in the viewer's time zone (the server's may differ).
    return {
      final: true,
      text: (
        <>
          Final — signed off by {pageant.signedOffName || "the director"} on <LocalTime value={pageant.signedOffAt} format="long" />
        </>
      ),
    };
  }
  return {
    final: false,
    text:
      pageant.status === "COMPLETE"
        ? "PROVISIONAL — results have not been signed off"
        : "PROVISIONAL — judging is still open, so results may change",
  };
}

/**
 * Heading printed at the top of each printout: what it is, the pageant, when it was printed and
 * whether the results are final (`showStamp` off for printouts that aren't about results).
 */
export function PrintHeader({ pageant, title, subtitle, printedAt = new Date(), showStamp = true }) {
  const stamp = resultsStamp(pageant);
  return (
    <header className="mb-4 border-b border-stone-300 pb-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-2xl text-stone-900">{title}</h1>
        <p className="text-xs text-stone-500">
          Printed <LocalTime value={printedAt} format="long" />
        </p>
      </div>
      <p className="text-sm text-stone-700">
        {pageant.name}
        {pageant.eventDate ? ` · ${formatDate(pageant.eventDate)}` : ""}
        {pageant.location ? ` · ${pageant.location}` : ""}
        {subtitle ? <> · {subtitle}</> : null}
      </p>
      {showStamp && (
        <p
          className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold ${
            stamp.final ? "bg-emerald-50 text-emerald-800" : "border border-amber-400 bg-amber-50 text-amber-900"
          }`}
        >
          {stamp.text}
        </p>
      )}
    </header>
  );
}
