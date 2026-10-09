import { NextResponse } from "next/server";
import { requireCtx } from "@/server/context";
import { AppError, forbidden } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { MAX_BYTES, ImportError, commitImport, previewImport } from "@/server/services/import";

export const dynamic = "force-dynamic";

const STATUS = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 400, CONFLICT: 409, RATE_LIMITED: 429, ACCOUNT_CREATED: 400 } as const;
const fail = (code: string, message: string, status: number, extra: object = {}) =>
  NextResponse.json({ error: { code, message, ...extra } }, { status });
const LIMIT = MAX_BYTES + 64 * 1024; // file + multipart overhead
const BAD_FILE = "CSV files must be between 1 byte and 10 MB.";

/** Reads at most LIMIT bytes (chunked bodies have no content-length to trust); null when over the cap or not multipart. */
async function cappedFormData(req: Request) {
  if (!req.body) return null;
  const chunks: Uint8Array[] = [];
  let n = 0;
  for await (const c of req.body as unknown as AsyncIterable<Uint8Array>) {
    if ((n += c.byteLength) > LIMIT) return null; // leaving the loop cancels the stream
    chunks.push(c);
  }
  return new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData().catch(() => null);
}

/** Route handlers skip Next's server-action origin check; do the same one here (CSRF). No Origin = non-browser client, allowed like Next does. */
function crossOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  return URL.canParse(origin) ? new URL(origin).host !== host : true; // "null" origin (sandboxed frame) is cross-origin
}

export async function POST(req: Request) {
  try {
    if (crossOrigin(req)) throw forbidden();
    const ctx = await requireCtx();
    const mode = new URL(req.url).searchParams.get("mode");
    if (mode !== "preview" && mode !== "commit") return fail("VALIDATION", "Unknown import mode.", 400);
    if (ctx.isDemo) throw forbidden(); // before buffering a body
    rateLimit(`import-req:${ctx.workspaceId}`, 10, 15 * 60_000); // also before buffering; the service's own limit runs after
    if (Number(req.headers.get("content-length") ?? 0) > LIMIT) return fail("VALIDATION", BAD_FILE, 400);
    const file = (await cappedFormData(req))?.get("file");
    if (!(file instanceof File)) return fail("VALIDATION", BAD_FILE, 400);
    const summary = await (mode === "preview" ? previewImport(ctx, file) : commitImport(ctx, file));
    return NextResponse.json({ mode, summary });
  } catch (e) {
    if (e instanceof ImportError) return fail(e.code, e.message, 400, { rowErrors: e.rowErrors, totalErrors: e.totalErrors });
    if (e instanceof AppError) return fail(e.code, e.message, STATUS[e.code]);
    console.error("[api/import] unexpected error:", e instanceof Error ? e.name : typeof e);
    return fail("INTERNAL", "Something went wrong. Please try again.", 500);
  }
}
