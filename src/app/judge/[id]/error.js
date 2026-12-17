"use client";

// Something went wrong loading a judging page. Rendered inside the judge layout, so a locked tablet
// stays locked (ROADMAP item 9). Scores waiting on the tablet are untouched.

import Link from "next/link";
import { useParams } from "next/navigation";

export default function JudgeError({ reset }) {
  const { id } = useParams();
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <h2 className="font-display text-2xl text-stone-900">This page couldn&rsquo;t load</h2>
      <p className="mt-2 text-stone-600">
        Check the connection and try again. Scores already on this tablet are kept and sent when it can.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex min-h-12 items-center rounded-lg bg-plum-700 px-5 font-medium text-white hover:bg-plum-800"
        >
          Try again
        </button>
        <Link
          href={`/judge/${id}`}
          className="inline-flex min-h-12 items-center rounded-lg border border-stone-300 bg-white px-5 font-medium text-stone-800 hover:bg-stone-50"
        >
          Back to judging
        </Link>
      </div>
    </div>
  );
}
