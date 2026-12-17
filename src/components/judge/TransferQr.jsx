"use client";

// One QR code drawn as an SVG made from React elements (no injected markup). Black on white with the
// standard 4-module quiet zone, sized to fill its container up to ~520px so a phone or webcam can read
// it off the tablet's screen.

import { useMemo } from "react";
import qrcode from "qrcode-generator";

const QUIET_ZONE = 4;

export default function TransferQr({ value, label }) {
  const { size, path } = useMemo(() => {
    // "L" keeps the code as sparse as possible for a ~600 character chunk; a screen doesn't get dirty.
    const qr = qrcode(0, "L");
    qr.addData(value, "Byte");
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) d += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
    return { size: count + QUIET_ZONE * 2, path: d };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="mx-auto block aspect-square w-full max-w-[520px] rounded-lg bg-white"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
