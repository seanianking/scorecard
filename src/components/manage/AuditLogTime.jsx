"use client";

import { useEffect, useState } from "react";

const FORMATS = {
  // "Dec 16, 2026, 3:04:05 PM"
  datetime: { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" },
  // "December 16, 2026 at 3:04 PM"
  long: { dateStyle: "long", timeStyle: "short" },
  // "Dec 16, 2026"
  date: { year: "numeric", month: "short", day: "numeric" },
  // "3:04:05 PM"
  time: { hour: "numeric", minute: "2-digit", second: "2-digit" },
};

/**
 * A date and time shown in the viewer's own time zone (the server's may differ). Until the browser
 * has formatted it, it shows the UTC time so the page never renders blank.
 */
export default function LocalTime({ value, format = "datetime" }) {
  const [text, setText] = useState(null);
  const iso = value ? new Date(value).toISOString() : null;
  useEffect(() => {
    if (!iso) return;
    setText(new Date(iso).toLocaleString([], FORMATS[format] ?? FORMATS.datetime));
  }, [iso, format]);
  if (!iso) return null;
  return <time dateTime={iso}>{text ?? `${iso.slice(0, 19).replace("T", " ")} UTC`}</time>;
}
