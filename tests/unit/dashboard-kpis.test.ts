import { describe, expect, it } from "vitest";
import { fmtChange, fmtPct } from "@/lib/format";
import { getDashboard } from "@/server/services/dashboard";
import { loadDemoData } from "@/server/services/data";
import { makeWorkspace } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");

describe("getDashboard (SLICE-1 KPIs)", () => {
  it("empty workspace -> empty, no KPIs with data", () => {
    const { ctx } = makeWorkspace();
    const d = getDashboard(ctx, "1m", NOW);
    expect(d).toMatchObject({ empty: true, hasData: false, dataEndsOn: null, stale: false });
    expect(d.kpis.find((k) => k.key === "revenue")).toMatchObject({ current: 0, previous: 0, change: null });
  });

  it("demo: planted displays on the 5 KPIs (AC-S3-4)", () => {
    const { ctx } = makeWorkspace();
    loadDemoData(ctx, NOW);
    const d = getDashboard({ ...ctx, dataVersion: 1 }, "1m", NOW);
    const k = Object.fromEntries(d.kpis.map((x) => [x.key, x]));
    expect(d.kpis).toHaveLength(5);
    expect(d.period.label).toBe("September 2026");
    expect(fmtChange(k.revenue.change)).toBe("-8.4%");
    expect(fmtPct(k.churn.previous!)).toBe("3.1%");
    expect(fmtPct(k.churn.current!)).toBe("4.8%");
    expect(k.churn.goodWhenUp).toBe(false);
    expect(d.stale).toBe(false);
    expect(d.dataEndsOn!.slice(0, 7)).toBe("2026-09");
  });

  it("stale flag when the data ends before the latest complete month", () => {
    const { ctx } = makeWorkspace();
    loadDemoData(ctx, NOW);
    const later = new Date("2027-01-15T12:00:00Z");
    expect(getDashboard({ ...ctx, dataVersion: 1 }, "1m", later).stale).toBe(true);
  });
});
