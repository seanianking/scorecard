import path from "node:path";
import { fileURLToPath } from "node:url";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Invite links carry tokens in the URL; never leak them via the Referer header.
  { key: "Referrer-Policy", value: "no-referrer" },
];

// The camera (ROADMAP item 10): the director or tabulator scans a tablet's QR codes on the Scoring tab.
// Permissions-Policy is fixed when a document first loads and in-app navigation keeps that document,
// so the staff side (dashboard, manage, sign-in, invites) allows it for this site; the judge,
// contestant and PIN sign-in pages, which never need it, keep it off. Exactly one rule sets
// Permissions-Policy on any path, so which rule wins never matters.
const noDevices = "camera=(), microphone=(), geolocation=()";
const cameraForScanning = "camera=(self), microphone=(), geolocation=()";
const NO_CAMERA_SECTIONS = "judge|compete|join";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A package-lock.json in a parent directory confuses Next's workspace-root detection.
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  poweredByHeader: false,
  experimental: {
    // Contestant photo uploads go through server actions (default limit is 1 MB).
    // Must stay above MAX_UPLOAD_BYTES in src/lib/photo-processing.js plus form overhead.
    serverActions: { bodySizeLimit: "11mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: `/:path((?!(?:${NO_CAMERA_SECTIONS})(?:/|$)).*)`,
        headers: [{ key: "Permissions-Policy", value: cameraForScanning }],
      },
      { source: `/:section(${NO_CAMERA_SECTIONS})/:rest*`, headers: [{ key: "Permissions-Policy", value: noDevices }] },
    ];
  },
};

export default nextConfig;
