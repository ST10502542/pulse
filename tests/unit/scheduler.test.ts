import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { report } from "@/server/db/schema";
import { runDueReports, startReportScheduler } from "@/server/scheduler";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");
const data = [ev({ date: "2026-09-28", customerId: "E", type: "new", amountCents: 30_000 }), ev({ date: "2026-10-04", customerId: "E", type: "trial" })];
const count = (ids: string[]) => db.select().from(report).where(inArray(report.workspaceId, ids)).all().length;

describe("runDueReports", () => {
  it("creates missing reports for workspaces with data, skips empty ones, and is idempotent", () => {
    const a = seedEvents(makeWorkspace(), data);
    const b = seedEvents(makeWorkspace({ tz: "Asia/Tokyo" }), data);
    const empty = makeWorkspace().ctx;
    const ids = [a.workspaceId, b.workspaceId, empty.workspaceId];

    runDueReports(NOW);
    expect(count([a.workspaceId])).toBe(1);
    expect(count([b.workspaceId])).toBe(1);
    expect(count([empty.workspaceId])).toBe(0);

    const stamp = db.select().from(report).where(eq(report.workspaceId, a.workspaceId)).get()!.generatedAt.getTime();
    runDueReports(new Date(NOW.getTime() + 3_600_000));
    expect(count(ids)).toBe(2);
    expect(db.select().from(report).where(eq(report.workspaceId, a.workspaceId)).get()!.generatedAt.getTime()).toBe(stamp); // "keep"
  });

  it("starts one schedule per process", () => {
    const key = Symbol.for("pulse.reportScheduler");
    const g = globalThis as Record<symbol, { stop(): void } | undefined>;
    startReportScheduler();
    const first = g[key];
    startReportScheduler();
    try {
      expect(first).toBeDefined();
      expect(g[key]).toBe(first);
    } finally {
      first?.stop();
      delete g[key];
    }
  });
});
