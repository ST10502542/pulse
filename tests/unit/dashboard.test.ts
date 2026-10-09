import { describe, expect, it } from "vitest";
import { avgMonthlyChurn, buildLedger, mrrAt, revenue } from "@/server/domain/metrics";
import { generateDemoEvents } from "@/server/seed/generator";
import { getDashboard } from "@/server/services/dashboard";
import { loadLedger } from "@/server/services/data";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");

function demoCtx() {
  const ws = makeWorkspace();
  return seedEvents(ws, generateDemoEvents("2026-09"));
}

describe("getDashboard (full DTO)", () => {
  const ctx = demoCtx();

  it("demo: 5 KPIs, 12-point sparklines, 12-month trend, top products (AC-S3-1/5)", () => {
    const d = getDashboard(ctx, "1m", NOW);
    expect(d.kpis.map((k) => k.key)).toEqual(["revenue", "mrr", "customers", "churn", "conversion"]);
    for (const k of d.kpis) expect(k.spark).toHaveLength(12);
    expect(d.kpis[0].spark.at(-1)!.value).toBe(d.kpis[0].current);
    expect(d.kpis[1].spark.at(-1)!.value).toBe(d.kpis[1].current);
    expect(d.trend).toHaveLength(12);
    expect(d.trend.at(-1)!.month).toBe("2026-09");
    expect(d.trend.at(-1)!.revenueCents).toBe(d.kpis[0].current);
    expect(d.topProducts.length).toBeGreaterThan(0);
    expect(d.forecast.ok).toBe(true);
  });

  it("Revenue and MRR differ on the demo (annual plans)", () => {
    const [rev, mrr] = getDashboard(ctx, "1m", NOW).kpis;
    expect(rev.current).not.toBe(mrr.current);
  });

  it("3m / 12m use whole-period definitions (AC-S3-2)", () => {
    const l = loadLedger(ctx);
    for (const [key, months] of [["3m", 3], ["12m", 12]] as const) {
      const d = getDashboard(ctx, key, NOW);
      const first = key === "3m" ? "2026-07-01" : "2025-10-01";
      expect(d.kpis[0].current).toBe(revenue(l, { start: first, end: "2026-09-30" }));
      expect(d.kpis[1].current).toBe(mrrAt(l, "2026-09-30"));
      expect(d.period.label).toBe(key === "3m" ? "Jul to Sep 2026" : "Oct 2025 to Sep 2026");
      expect(months).toBeGreaterThan(0);
    }
  });

  it("goodWhenUp is false only for churn; rate KPIs carry points, others pct (AC-S3-3)", () => {
    const d = getDashboard(ctx, "1m", NOW);
    expect(d.kpis.map((k) => k.goodWhenUp)).toEqual([true, true, true, false, true]);
    const churn = d.kpis[3];
    expect(churn.change).toBeCloseTo(churn.current! - churn.previous!, 9);
  });

  it("churn is labelled and averaged per month for 3m / 12m (D2)", () => {
    const l = loadLedger(ctx);
    const one = getDashboard(ctx, "1m", NOW).kpis[3];
    expect([one.label, one.avgMonthly]).toEqual(["Churn", undefined]);
    const three = getDashboard(ctx, "3m", NOW).kpis[3];
    expect([three.label, three.avgMonthly]).toEqual(["Churn (avg / mo)", true]);
    expect(three.current).toBeCloseTo(avgMonthlyChurn(l, { start: "2026-07-01", end: "2026-09-30" })!, 9);
    expect(getDashboard(ctx, "12m", NOW).kpis[3].label).toBe("Churn (avg / mo)");
  });

  it("empty workspace -> empty, null sparks, no forecast", () => {
    const d = getDashboard(makeWorkspace().ctx, "1m", NOW);
    expect(d.empty).toBe(true);
    expect(d.trend).toEqual([]);
    expect(d.topProducts).toEqual([]);
    expect(d.forecast.ok).toBe(false);
    expect(d.kpis.every((k) => k.spark.every((s) => s.value === null))).toBe(true);
  });

  it("short history: previous period without data gives null change (AC-S3-6) and trims the trend", () => {
    const c = seedEvents(makeWorkspace(), [
      ev({ date: "2026-09-02", customerId: "a", type: "new", amountCents: 5000 }),
      ev({ date: "2026-09-12", customerId: "b", type: "trial" }),
    ]);
    const d = getDashboard(c, "1m", NOW);
    expect(d.kpis[0]).toMatchObject({ current: 5000, previous: 0, change: null });
    expect(d.trend).toEqual([{ month: "2026-09", revenueCents: 5000 }]);
    expect(d.kpis[0].spark.filter((s) => s.value !== null)).toHaveLength(1);
    expect(d.forecast).toEqual({ ok: false, reason: "Forecast needs at least 6 months of data." });
  });

  it("stale flag when data ends before the latest complete month", () => {
    expect(getDashboard(ctx, "1m", new Date("2027-01-15T12:00:00Z")).stale).toBe(true);
    expect(getDashboard(ctx, "1m", NOW).stale).toBe(false);
  });

  it("performance: ledger build of 150k events < 1.5 s, cached dashboard < 500 ms", () => {
    const base = generateDemoEvents("2026-09");
    const big = Array.from({ length: Math.ceil(150_000 / base.length) }, (_, i) =>
      base.map((e) => ({ ...e, customerId: `${i}-${e.customerId}` })),
    )
      .flat()
      .slice(0, 150_000);
    let t = performance.now();
    const l = buildLedger(big);
    expect(performance.now() - t).toBeLessThan(1500);
    expect(l.events).toHaveLength(150_000);
    const bigCtx = seedEvents(makeWorkspace(), big);
    getDashboard(bigCtx, "12m", NOW); // warm (loads + caches the 150k ledger)
    t = performance.now();
    getDashboard(bigCtx, "12m", NOW);
    expect(performance.now() - t).toBeLessThan(500);
  }, 30_000); // timeout covers seeding 150k rows into SQLite; the asserted budgets above are unchanged
});

describe("getDashboard tenant isolation (security)", () => {
  it("never shows another workspace's data, even with a matching data version (ledger cache is keyed by workspace)", () => {
    const a = demoCtx();
    getDashboard(a, "1m", NOW); // warm A in the ledger cache
    const b = seedEvents(makeWorkspace(), [ev({ date: "2026-09-03", customerId: "B-1", type: "new", product: "B only" })]);
    const db = getDashboard({ ...b, dataVersion: a.dataVersion }, "1m", NOW);
    expect(db.topProducts.map((p) => p.name)).toEqual(["B only"]);
    expect(db.kpis[0].current).toBe(10_000);
    const empty = getDashboard({ ...makeWorkspace().ctx, dataVersion: a.dataVersion }, "1m", NOW);
    expect(empty.empty).toBe(true);
    expect(empty.topProducts).toEqual([]);
  });
});
