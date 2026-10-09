// SLICE-5 acceptance, clock-dependent parts the browser cannot reach: the workspace timezone decides "today" (hence the
// latest complete month), changing it never rewrites stored events or saved weekly reports, and a failed replace leaves the old rows.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { event, report, workspace } from "@/server/db/schema";
import { getDashboard } from "@/server/services/dashboard";
import { replaceEvents } from "@/server/services/data";
import { updateTimezone } from "@/server/services/settings";
import type { Ev } from "@/server/domain/metrics";
import { ev, makeWorkspace, seedEvents } from "../helpers";

// September and October each have exactly one renewal, with different amounts, so the active "latest complete month" is visible.
const rows = [
  ev({ date: "2026-08-10", customerId: "C1", type: "new", amountCents: 10_000 }),
  ev({ date: "2026-09-10", customerId: "C1", type: "renewal", amountCents: 20_000 }),
  ev({ date: "2026-10-10", customerId: "C1", type: "renewal", amountCents: 30_000 }),
];
const rev = (ctx: ReturnType<typeof makeWorkspace>["ctx"], now: Date) => {
  const d = getDashboard(ctx, "1m", now);
  return { label: d.period.label, cents: Math.round(d.kpis.find((k) => k.key === "revenue")!.current!) };
};
const rowsOf = (id: string) => db.select().from(event).where(eq(event.workspaceId, id)).all();

describe("timezone decides 'today' (Q4, edge case: user changes the timezone)", () => {
  it("at 2026-10-31 20:00Z it is still October in UTC but already November in Pacific/Kiritimati (UTC+14)", () => {
    const ws = makeWorkspace();
    const ctx = seedEvents(ws, rows);
    const now = new Date("2026-10-31T20:00:00Z");
    expect(rev(ctx, now)).toEqual({ label: "September 2026", cents: 20_000 });
    expect(rev({ ...ctx, timezone: "Pacific/Kiritimati" }, now)).toEqual({ label: "October 2026", cents: 30_000 });
  });

  it("at 2026-11-01 05:00Z it is already November in UTC but still October 31 in Etc/GMT+12 (UTC-12)", () => {
    const ctx = seedEvents(makeWorkspace(), rows);
    const now = new Date("2026-11-01T05:00:00Z");
    expect(rev(ctx, now).label).toBe("October 2026");
    expect(rev({ ...ctx, timezone: "Etc/GMT+12" }, now).label).toBe("September 2026");
  });

  it("updateTimezone persists the zone, leaves events and saved weekly reports exactly as they were, and the next read uses the new zone", () => {
    const ws = makeWorkspace();
    const ctx = seedEvents(ws, rows);
    db.insert(report).values({ workspaceId: ctx.workspaceId, weekStart: "2026-10-19", weekEnd: "2026-10-25", generatedAt: new Date(1_790_000_000_000), payload: { saved: 123 } as never }).run();
    const savedReport = db.select().from(report).where(eq(report.workspaceId, ctx.workspaceId)).all();
    const savedRows = rowsOf(ctx.workspaceId);

    expect(updateTimezone(ctx, "Pacific/Kiritimati")).toEqual({ timezone: "Pacific/Kiritimati" });
    const stored = db.select().from(workspace).where(eq(workspace.id, ctx.workspaceId)).get()!;
    expect(stored.timezone).toBe("Pacific/Kiritimati");
    expect(stored.dataVersion).toBe(ctx.dataVersion); // no data replacement
    expect(rowsOf(ctx.workspaceId)).toEqual(savedRows);
    expect(db.select().from(report).where(eq(report.workspaceId, ctx.workspaceId)).all()).toEqual(savedReport);
    expect(rev({ ...ctx, timezone: stored.timezone }, new Date("2026-10-31T20:00:00Z")).label).toBe("October 2026");
  });

  it("rejects things that are not IANA zones and never changes the stored value", () => {
    const ctx = seedEvents(makeWorkspace(), rows);
    for (const bad of ["est", "+01:00", "Mars/Base", "", "UTC+2", "<script>"]) {
      expect(() => updateTimezone(ctx, bad), bad).toThrow();
    }
    expect(db.select().from(workspace).where(eq(workspace.id, ctx.workspaceId)).get()!.timezone).toBe("UTC");
  });

  it("the shared demo workspace cannot change its timezone", () => {
    const ctx = { ...makeWorkspace().ctx, isDemo: true };
    expect(() => updateTimezone(ctx, "Asia/Tokyo")).toThrow();
  });
});

describe("AC-S5-4: a failure partway through a replace leaves the previous data exactly as it was", () => {
  it("rows, data_version and weekly reports survive when a later chunk is rejected by the database", () => {
    const ws = makeWorkspace();
    const ctx = seedEvents(ws, rows);
    db.insert(report).values({ workspaceId: ctx.workspaceId, weekStart: "2026-10-19", weekEnd: "2026-10-25", generatedAt: new Date(1_790_000_000_000), payload: {} as never }).run();
    const before = rowsOf(ctx.workspaceId);
    const v = db.select().from(workspace).where(eq(workspace.id, ctx.workspaceId)).get()!.dataVersion;
    // 1,000 good rows go in first, the 1,001st carries a billing value the CHECK constraint refuses
    const next: Ev[] = Array.from({ length: 1001 }, (_, i) =>
      ev({ date: "2026-09-10", customerId: `N${i}`, type: "new", ...(i === 1000 ? { billing: "weekly" as never } : {}) }),
    );
    expect(() => replaceEvents(ctx, next)).toThrow();
    expect(rowsOf(ctx.workspaceId)).toEqual(before);
    expect(db.select().from(workspace).where(eq(workspace.id, ctx.workspaceId)).get()!.dataVersion).toBe(v);
    expect(db.select().from(report).where(eq(report.workspaceId, ctx.workspaceId)).all()).toHaveLength(1);
  });
});
