// Receives score sheet changes from a judge's tablet (see src/components/judge/useSheetSync.js).
//
// A JSON route rather than a server action so the tablet can time requests out, send the last changes
// with `keepalive` as the page closes, and retry on its own schedule.
//
// Replies:
//   200 { status: "ok", results: [{ key, outcome, reason?, server? }], roster, now }
//   400 { status: "invalid", message }      malformed request (413 when too large)
//   401 { status: "signed-out" }            session expired; the tablet keeps the changes
//   403 { status: "forbidden" }             cross-site request
//   404 { status: "not-found" }             not a judge of this pageant
//   409 { status: "closed" }                judging isn't open
//   409 { status: "submitted" }             this judge submitted their scores; the director must reopen them

import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { saveSections, SheetLocked } from "@/lib/sheet-store";
import { MAX_BATCH } from "@/lib/sheet-sync";

const MAX_BODY_BYTES = 1_000_000;
const id = z.string().min(1).max(64);

const Body = z.object({
  entries: z
    .array(
      z.object({
        contestantId: id,
        eventId: id,
        version: z.number().int().positive().max(8.64e15),
        scores: z.array(z.object({ criterionId: id, value: z.number().finite().nullable() })).max(50),
        ticks: z.array(id).max(200),
        comment: z.string().max(10_000),
      }),
    )
    .max(MAX_BATCH),
});

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Only accept requests made by this site's own pages (defence in depth on top of SameSite cookies). */
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The request body as text, or null when it's bigger than `limit` bytes (stops reading at the limit). */
async function readCapped(request, limit) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request, { params }) {
  if (!sameOrigin(request)) return reply({ status: "forbidden" }, 403);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return reply({ status: "invalid", message: "Expected JSON." }, 400);
  }

  const user = await getCurrentUser();
  if (!user) return reply({ status: "signed-out" }, 401);

  const { pageantId } = await params;
  const judge = await db.judge.findUnique({
    where: { pageantId_userId: { pageantId: String(pageantId), userId: user.id } },
    include: { pageant: true },
  });
  if (!judge) return reply({ status: "not-found" }, 404);
  if (judge.pageant.status !== "JUDGING") return reply({ status: "closed" }, 409);
  if (judge.submittedAt) return reply({ status: "submitted" }, 409);

  const text = await readCapped(request, MAX_BODY_BYTES);
  if (text === null) return reply({ status: "invalid", message: "Too many changes in one request." }, 413);
  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(text));
  } catch {
    return reply({ status: "invalid", message: "Expected JSON." }, 400);
  }
  if (!parsed.success) return reply({ status: "invalid", message: "Some changes weren't in the expected format." }, 400);

  let saved;
  try {
    saved = await saveSections({
      judge,
      pageant: judge.pageant,
      actor: { id: user.id, name: user.name },
      entries: parsed.data.entries,
    });
  } catch (error) {
    // Submitted or closed part-way through. Sections already saved are kept; the tablet keeps the
    // rest (and resends the saved ones later, which the server then treats as already saved).
    if (error instanceof SheetLocked) return reply({ status: error.state }, 409);
    throw error;
  }
  const { results, roster } = saved;
  // `now` lets the tablet stamp its changes in server time.
  return reply({ status: "ok", results, roster, now: Date.now() });
}
