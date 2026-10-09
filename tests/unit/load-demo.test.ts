import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { event, workspace } from "@/server/db/schema";
import { loadDemoData, loadLedger, refreshDemoIfStale, hasData } from "@/server/services/data";
import { DEMO_SLUG } from "@/server/seed/constants";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");
const count = (workspaceId: string) => db.select().from(event).where(eq(event.workspaceId, workspaceId)).all().length;
const version = (workspaceId: string) => db.select().from(workspace).where(eq(workspace.id, workspaceId)).get()!.dataVersion;

describe("loadDemoData", () => {
  it("fills an empty workspace and bumps the data version", () => {
    const a = makeWorkspace();
    const other = makeWorkspace();
    seedEvents(other, [ev({ date: "2026-01-05", customerId: "X", type: "renewal" })]);
    expect(hasData(a.ctx)).toBe(false);
    const { rows } = loadDemoData(a.ctx, NOW);
    expect(rows).toBeGreaterThan(10_000);
    expect(count(a.ctx.workspaceId)).toBe(rows);
    expect(version(a.ctx.workspaceId)).toBe(1);
    expect(hasData(a.ctx)).toBe(true);
    expect(count(other.ctx.workspaceId)).toBe(1); // other workspace untouched
  });

  it("replaces existing rows, and the ledger cache follows the version", () => {
    const a = makeWorkspace();
    const ctx = seedEvents(a, [ev({ date: "2026-01-05", customerId: "OLD", type: "renewal" })]);
    expect(loadLedger(ctx).customers.has("OLD")).toBe(true);
    loadDemoData(ctx, NOW);
    expect(version(a.ctx.workspaceId)).toBe(2);
    const fresh = loadLedger({ workspaceId: ctx.workspaceId, dataVersion: 2 });
    expect(fresh.customers.has("OLD")).toBe(false);
    expect(fresh.lastDate!.slice(0, 7)).toBe("2026-09"); // latest complete month before 2026-10-09
  });

  it("uses the workspace timezone for the latest complete month", () => {
    const a = makeWorkspace({ tz: "Pacific/Kiritimati" }); // already Nov 1 there
    loadDemoData(a.ctx, new Date("2026-10-31T12:00:00Z"));
    expect(loadLedger({ workspaceId: a.ctx.workspaceId, dataVersion: 1 }).lastDate!.slice(0, 7)).toBe("2026-10");
  });

  it("refuses the shared demo workspace (AC-S2-5)", () => {
    const a = makeWorkspace();
    expect(() => loadDemoData({ ...a.ctx, isDemo: true }, NOW)).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(count(a.ctx.workspaceId)).toBe(0);
  });

  it("refreshDemoIfStale regenerates only when the newest month is not the latest complete month", () => {
    const d = makeWorkspace({ slug: DEMO_SLUG, tz: "UTC" });
    seedEvents(d, [ev({ date: "2026-03-05", customerId: "OLD", type: "renewal" })]);
    refreshDemoIfStale(NOW);
    expect(count(d.ctx.workspaceId)).toBeGreaterThan(10_000);
    const v = version(d.ctx.workspaceId);
    refreshDemoIfStale(NOW); // already fresh -> no-op
    expect(version(d.ctx.workspaceId)).toBe(v);
  });
});
