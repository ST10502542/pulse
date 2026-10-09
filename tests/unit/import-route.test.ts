import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { event } from "@/server/db/schema";
import { UnauthenticatedError } from "@/server/errors";
import type { Ctx } from "@/server/context";
import { makeWorkspace } from "../helpers";

let current: Ctx | null = null;
vi.mock("@/server/context", () => ({
  requireCtx: async () => {
    if (!current) throw new UnauthenticatedError();
    return current;
  },
}));
const { POST } = await import("@/app/api/import/route");

const H = "date,customer_id,segment,product,country,event_type,amount";
const call = (mode: string, text: string | null, name = "d.csv", headers: Record<string, string> = {}) => {
  const body = new FormData();
  if (text !== null) body.set("file", new File([text], name, { type: "text/csv" }));
  return POST(new Request(`http://x/api/import?mode=${mode}`, { method: "POST", body, headers }));
};
const count = () => db.select().from(event).where(eq(event.workspaceId, current!.workspaceId)).all().length;

describe("POST /api/import", () => {
  beforeEach(() => {
    current = makeWorkspace().ctx;
  });

  it("401 without a session, 400 for an unknown mode or a missing file", async () => {
    current = null;
    expect((await call("preview", `${H}\n`)).status).toBe(401);
    current = makeWorkspace().ctx;
    expect((await call("bogus", `${H}\n`)).status).toBe(400);
    expect((await call("preview", null)).status).toBe(400);
  });

  it("preview then commit return the summary; commit writes", async () => {
    const csv = `${H}\n2026-01-05,C1,SMB,P,US,new,5\n`;
    const p = await call("preview", csv);
    expect(p.status).toBe(200);
    expect(await p.json()).toMatchObject({ mode: "preview", summary: { rows: 1, customers: 1 } });
    expect(count()).toBe(0);
    expect((await (await call("commit", csv)).json()).mode).toBe("commit");
    expect(count()).toBe(1);
  });

  it("400 with row-numbered errors for an invalid file; nothing written", async () => {
    const res = await call("commit", `${H}\n2026-01-05,C1,Giant,P,US,new,5\n`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "VALIDATION", message: expect.any(String), rowErrors: [{ row: 2, column: "segment", reason: expect.any(String) }], totalErrors: 1 },
    });
    expect(count()).toBe(0);
  });

  it("403 in the demo workspace and 429 past the rate limit", async () => {
    current = { ...current!, isDemo: true };
    expect((await call("commit", `${H}\n`)).status).toBe(403);
    current = makeWorkspace().ctx;
    for (let i = 0; i < 10; i++) await call("preview", `${H}\n`);
    expect((await call("preview", `${H}\n`)).status).toBe(429);
  });

  it("403 for a cross-origin POST (CSRF); same-origin and Origin-less requests pass", async () => {
    const csv = `${H}\n2026-01-05,C1,SMB,P,US,new,5\n`;
    expect((await call("commit", csv, "d.csv", { origin: "https://evil.example", host: "x" })).status).toBe(403);
    expect((await call("commit", csv, "d.csv", { origin: "null", host: "x" })).status).toBe(403);
    expect(count()).toBe(0);
    expect((await call("preview", csv, "d.csv", { origin: "http://x", host: "x" })).status).toBe(200);
    expect((await call("preview", csv)).status).toBe(200);
  });

  it("rate-limits before reading the body", async () => {
    for (let i = 0; i < 10; i++) await call("preview", `${H}\n`);
    const huge = new Request("http://x/api/import?mode=preview", { method: "POST", body: "x", headers: { "content-type": "multipart/form-data; boundary=b" } });
    expect((await POST(huge)).status).toBe(429); // 429, not the 400 a parsed (bad) body would give
  });
});
