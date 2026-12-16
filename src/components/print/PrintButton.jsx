"use client";

export function PrintButton({ label = "Print or save as PDF" }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center justify-center rounded-md bg-plum-700 px-4 py-2 text-sm font-medium text-white hover:bg-plum-800"
    >
      {label}
    </button>
  );
}
