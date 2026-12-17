"use client";

// A missing page inside judging (a contestant removed since the list loaded, say). Rendered inside the
// judge layout, so a locked tablet stays locked and the only way out is back to judging (ROADMAP item 9).

import Link from "next/link";
import { useParams } from "next/navigation";

export default function JudgeNotFound() {
  const { id } = useParams();
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <h2 className="font-display text-2xl text-stone-900">That page isn&rsquo;t available</h2>
      <p className="mt-2 text-stone-600">
        The director may have changed the contestants or your categories. Your scores on this tablet are kept.
      </p>
      <Link
        href={`/judge/${id}`}
        className="mt-6 inline-flex min-h-12 items-center rounded-lg bg-plum-700 px-5 font-medium text-white hover:bg-plum-800"
      >
        Back to judging
      </Link>
    </div>
  );
}
