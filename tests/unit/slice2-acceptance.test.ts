// SLICE-2 acceptance (QA): drives the public getDashboard service and checks results against an
// independent recompute from raw event rows (never through metrics.ts).
import { describe, expect, it } from "vitest";
import { fmtChange, fmtPct } from "@/lib/format";
import type { Ev } from "@/server/domain/metrics";
import { generateDemoEvents } from "@/server/seed/generator";
import { getDashboard } from "@/server/services/dashboard";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");
const rawRevenue = (rows: Ev[], start: string, end: string, product?: string) =>
  rows
    .filter((e) => (e.type === "new" || e.type === "renewal") && e.date >= start && e.date <= end && (!product || e.product === product))
    .reduce((s, e) => s + e.amountCents, 0);

const ANCHORS: [string, Date][] = [
  ["2026-09", new Date("2026-10-09T12:00:00Z")],
  ["2027-01", new Date("2027-02-10T12:00:00Z")],
  ["2028-02", new Date("2028-03-10T12:00:00Z")],
];

describe("SLICE-2 acceptance: demo story + Revenue != MRR for all 3 anchors", () => {
  for (const [anchor, now] of ANCHORS) {
    it(`anchor ${anchor}: dashboard shows -8.4%, 3.1% -> 4.8%, Revenue != MRR (AC-S3-4)`, () => {
      const rows = generateDemoEvents(anchor);
      const ctx = seedEvents(makeWorkspace(), rows);
      const d = getDashboard(ctx, "1m", now);
      const [rev, mrr, , churn] = d.kpis;
      expect(d.period.label).toMatch(/\d{4}$/);
      expect(fmtChange(rev.change)).toBe("-8.4%");
      expect(fmtPct(churn.previous!)).toBe("3.1%");
      expect(fmtPct(churn.current!)).toBe("4.8%");
      expect(rev.current).not.toBe(mrr.current);
      // independent recompute of revenue (AC-S3-7 spirit: value equals the raw definition)
      const [y, m] = anchor.split("-").map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      expect(rev.current).toBe(rawRevenue(rows, `${anchor}-01`, `${anchor}-${last}`));
      // the planted numbers are the only thing sparklines end on
      expect(rev.spark.at(-1)!.value).toBe(rev.current);
      expect(mrr.spark.at(-1)!.value).toBe(mrr.current);
    });
  }
});

describe("SLICE-2 acceptance: forecast (AC-S8-1..5) through the dashboard", () => {
  it("demo forecast: 3 points, continues after the last actual month, low <= point <= high, >= 0, deterministic", () => {
    for (const [anchor, now] of ANCHORS) {
      const ctx = seedEvents(makeWorkspace(), generateDemoEvents(anchor));
      const a = getDashboard(ctx, "1m", now);
      const b = getDashboard(ctx, "1m", now);
      expect(a.forecast).toEqual(b.forecast);
      if (!a.forecast.ok) throw new Error("forecast expected");
      expect(a.forecast.points).toHaveLength(3);
      expect(a.forecast.points[0].month > a.trend.at(-1)!.month).toBe(true);
      for (const p of a.forecast.points) {
        expect(p.cents).toBeGreaterThanOrEqual(0);
        expect(p.lowCents).toBeGreaterThanOrEqual(0);
        expect(p.lowCents).toBeLessThanOrEqual(p.cents);
        expect(p.cents).toBeLessThanOrEqual(p.highCents);
        expect(Number.isInteger(p.cents)).toBe(true);
      }
    }
  });

  it("AC-S8-3: 5 complete months -> no forecast + exact note; 6 months -> forecast", () => {
    const mk = (n: number) => {
      const rows: Ev[] = [];
      for (let i = 0; i < n; i++) {
        const mm = String(9 - (n - 1 - i)).padStart(2, "0"); // ends 2026-09
        rows.push(ev({ date: `2026-${mm}-05`, customerId: "a", type: i === 0 ? "new" : "renewal", amountCents: 10_000 + i * 500 }));
      }
      return seedEvents(makeWorkspace(), rows);
    };
    expect(getDashboard(mk(5), "1m", NOW).forecast).toEqual({ ok: false, reason: "Forecast needs at least 6 months of data." });
    expect(getDashboard(mk(6), "1m", NOW).forecast.ok).toBe(true);
  });

  it("AC-S8-4: a collapsing revenue series never forecasts below 0", () => {
    const rows: Ev[] = [];
    const amts = [900_000, 700_000, 500_000, 300_000, 150_000, 40_000, 10_000];
    amts.forEach((a, i) => rows.push(ev({ date: `2026-0${3 + i}-05`.replace("2026-010", "2026-10"), customerId: "a", type: i === 0 ? "new" : "renewal", amountCents: a })));
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", new Date("2026-10-09T12:00:00Z"));
    if (!d.forecast.ok) throw new Error("forecast expected");
    for (const p of d.forecast.points) {
      expect(p.cents).toBeGreaterThanOrEqual(0);
      expect(p.lowCents).toBeGreaterThanOrEqual(0);
      expect(p.highCents).toBeGreaterThanOrEqual(p.cents);
    }
  });
});

describe("SLICE-2 acceptance: top products (AC-S6-1/2/4)", () => {
  it("top 5 + Other, shares sum to 100 within display rounding, sorted, ties by name, zero-revenue excluded", () => {
    const rows: Ev[] = [];
    const prices: Record<string, number> = { Zeta: 100_00, Alpha: 100_00, Mid: 50_00, P4: 40_00, P5: 30_00, P6: 20_00, P7: 10_00, P8: 3_33 };
    Object.entries(prices).forEach(([p, c], i) => {
      rows.push(ev({ date: "2026-08-03", customerId: `c${i}`, type: "new", product: p, amountCents: c }));
      rows.push(ev({ date: "2026-09-03", customerId: `c${i}`, type: "renewal", product: p, amountCents: c }));
    });
    // a product that only had revenue last month must not be listed
    rows.push(ev({ date: "2026-08-03", customerId: "gone", type: "new", product: "OldOnly", amountCents: 99_00 }));
    rows.push(ev({ date: "2026-09-04", customerId: "gone", type: "churn" }));
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", NOW);
    const names = d.topProducts.map((p) => p.name);
    expect(names.slice(0, 2)).toEqual(["Alpha", "Zeta"]); // tie -> alphabetical
    expect(names).toHaveLength(6);
    expect(names.at(-1)).toBe("Other");
    expect(names).not.toContain("OldOnly");
    const total = rawRevenue(rows, "2026-09-01", "2026-09-30");
    expect(d.topProducts.reduce((s, p) => s + p.revenueCents, 0)).toBe(total);
    const displayed = d.topProducts.reduce((s, p) => s + Number(fmtPct(p.sharePct).replace("%", "")), 0);
    expect(Math.abs(displayed - 100)).toBeLessThanOrEqual(0.3); // 6 rows x 0.05 rounding
    expect(d.topProducts.find((p) => p.name === "Other")!.revenueCents).toBe(10_00 + 3_33 + 20_00);
  });

  it("demo: every listed product's revenue equals the raw sum; at most 5 + Other", () => {
    const rows = generateDemoEvents("2026-09");
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", NOW);
    expect(d.topProducts.length).toBeLessThanOrEqual(6);
    for (const p of d.topProducts.filter((p) => p.name !== "Other"))
      expect(p.revenueCents).toBe(rawRevenue(rows, "2026-09-01", "2026-09-30", p.name));
    const sorted = d.topProducts.filter((p) => p.name !== "Other").map((p) => p.revenueCents);
    expect([...sorted].sort((a, b) => b - a)).toEqual(sorted);
  });
});

describe("SLICE-2 acceptance: divide-by-zero and periods (AC-S3-6, AC-S3-2)", () => {
  it("no previous-period data: every change is null (-> n/a), JSON has no NaN/Infinity", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-02", customerId: "a", type: "new", amountCents: 5000 })]);
    for (const k of ["1m", "3m", "12m"] as const) {
      const d = getDashboard(ctx, k, NOW);
      const json = JSON.stringify(d);
      expect(json).not.toMatch(/NaN|Infinity/);
      expect(d.kpis[0].change).toBeNull();
      expect(fmtChange(d.kpis[0].change)).toBe("n/a");
    }
  });

  it("3m and 12m revenue equal the raw sum over the period", () => {
    const rows = generateDemoEvents("2026-09");
    const ctx = seedEvents(makeWorkspace(), rows);
    expect(getDashboard(ctx, "3m", NOW).kpis[0].current).toBe(rawRevenue(rows, "2026-07-01", "2026-09-30"));
    expect(getDashboard(ctx, "12m", NOW).kpis[0].current).toBe(rawRevenue(rows, "2025-10-01", "2026-09-30"));
    expect(getDashboard(ctx, "3m", NOW).kpis[0].previous).toBe(rawRevenue(rows, "2026-04-01", "2026-06-30"));
  });

  it("trend = last 12 complete months of raw monthly revenue (AC-S3-5)", () => {
    const rows = generateDemoEvents("2026-09");
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", NOW);
    expect(d.trend).toHaveLength(12);
    expect(d.trend[0].month).toBe("2025-10");
    for (const t of d.trend) expect(t.revenueCents).toBe(rawRevenue(rows, `${t.month}-01`, `${t.month}-31`));
  });
});

// ---- Round 2 (orchestrator D1, D2, D5) ----
const at = (s: string) => new Date(`${s}T12:00:00Z`);
const annual = (p: Partial<Ev> & Pick<Ev, "date" | "customerId" | "type">) => ev({ billing: "annual", amountCents: 1_200_00, ...p });

describe("SLICE-2 round 2 acceptance: billing semantics (D1)", () => {
  it("annual: revenue = billed amount in the billing month, MRR = amount/12, customer counted, no churn", () => {
    const ctx = seedEvents(makeWorkspace(), [annual({ date: "2026-03-10", customerId: "a", type: "new" })]);
    const d = getDashboard(ctx, "1m", at("2026-10-09")); // Sep 2026: six months after billing
    const [rev, mrr, cust, churn] = d.kpis;
    expect(rev.current).toBe(0); // no billing in Sep
    expect(mrr.current).toBe(100_00);
    expect(cust.current).toBe(1);
    expect(churn.current).toBe(0);
    expect(d.trend.find((t) => t.month === "2026-03")!.revenueCents).toBe(1_200_00);
    expect(d.trend.filter((t) => t.month !== "2026-03").every((t) => t.revenueCents === 0)).toBe(true);
    // billing month itself: revenue = 12x MRR
    const mar = getDashboard(ctx, "12m", at("2026-10-09"));
    expect(mar.kpis[0].current).toBe(1_200_00);
    expect(mar.kpis[1].current).not.toBe(mar.kpis[0].current);
  });

  it("annual MRR rounds to whole cents (100.00/yr -> 8.33/mo) and monthly stays amount", () => {
    const ctx = seedEvents(makeWorkspace(), [
      annual({ date: "2026-03-10", customerId: "a", type: "new", amountCents: 100_00 }),
      ev({ date: "2026-03-10", customerId: "m", type: "new", amountCents: 50_00 }),
    ]);
    expect(getDashboard(ctx, "1m", at("2026-10-09")).kpis[1].current).toBe(833 + 50_00);
  });

  it("12-month active coverage: active through month 11, covered at expiry-1, lapsed (not churn) after", () => {
    const ctx = seedEvents(makeWorkspace(), [annual({ date: "2026-03-10", customerId: "a", type: "new" })]);
    const feb27 = getDashboard(ctx, "1m", at("2027-03-10")); // Feb 2027, 11 months after
    expect(feb27.kpis[1].current).toBe(100_00);
    expect(feb27.kpis[2].current).toBe(1);
    const mar27 = getDashboard(ctx, "1m", at("2027-04-10")); // end of Mar 2027: coverage ended 2027-03-10
    expect(mar27.kpis[1].current).toBe(0);
    expect(mar27.kpis[2].current).toBe(0);
    expect(mar27.kpis[3].current).toBe(0); // lapsing is not churn
  });

  it("annual renewal on the expiry day keeps the customer, adds another 12x revenue, MRR unchanged", () => {
    const ctx = seedEvents(makeWorkspace(), [
      annual({ date: "2026-03-10", customerId: "a", type: "new" }),
      annual({ date: "2027-03-10", customerId: "a", type: "renewal" }),
    ]);
    const d = getDashboard(ctx, "1m", at("2027-04-10"));
    expect(d.kpis[0].current).toBe(1_200_00);
    expect(d.kpis[1].current).toBe(100_00);
    expect(d.kpis[2].current).toBe(1);
  });

  it("an in-term annual customer is not churn/other between billings; an explicit churn event is", () => {
    const base = [annual({ date: "2026-03-10", customerId: "a", type: "new" }), ev({ date: "2026-01-05", customerId: "m", type: "new" })];
    const quiet = getDashboard(seedEvents(makeWorkspace(), base), "1m", at("2026-10-09"));
    expect(quiet.kpis[3].current).toBe(0);
    const churned = getDashboard(seedEvents(makeWorkspace(), [...base, ev({ date: "2026-09-15", customerId: "a", type: "churn" })]), "1m", at("2026-10-09"));
    expect(churned.kpis[3].current).toBeCloseTo(50, 5); // 1 of 2 active at start of Sep
    expect(churned.kpis[1].current).toBe(10_000); // only the monthly customer remains
  });

  it("demo: annual rows exist on all 3 anchors, each with the same clean products, and Revenue != MRR in 1m/3m/12m", () => {
    for (const [anchor, now] of ANCHORS) {
      const rows = generateDemoEvents(anchor);
      expect(rows.some((r) => r.billing === "annual")).toBe(true);
      expect(new Set(rows.map((r) => r.product)).size).toBeLessThanOrEqual(5);
      const ctx = seedEvents(makeWorkspace(), rows);
      for (const k of ["1m", "3m", "12m"] as const) {
        const d = getDashboard(ctx, k, now);
        expect(d.kpis[0].current).not.toBe(d.kpis[1].current);
      }
    }
  });
});

describe("SLICE-2 round 2 acceptance: churn average per month (D2)", () => {
  // 10 monthly customers; churn: Jul 1 (of 10), Aug 1 (of 9), Sep 2 (of 8)
  const rows = [
    ...Array.from({ length: 10 }, (_, i) => ev({ date: "2026-01-05", customerId: `c${i}`, type: "new" })),
    ev({ date: "2026-07-10", customerId: "c0", type: "churn" }),
    ev({ date: "2026-08-10", customerId: "c1", type: "churn" }),
    ev({ date: "2026-09-10", customerId: "c2", type: "churn" }),
    ev({ date: "2026-09-11", customerId: "c3", type: "churn" }),
  ];
  const ctx = () => seedEvents(makeWorkspace(), rows);

  it("3m: label 'Churn (avg / mo)', value = mean of the three monthly rates, previous period compared", () => {
    const k = getDashboard(ctx(), "3m", NOW).kpis[3];
    expect(k.label).toBe("Churn (avg / mo)");
    expect(k.current).toBeCloseTo((10 + 100 / 9 + 25) / 3, 6);
    expect(k.previous).toBe(0);
  });

  it("1m: plain 'Churn' label and the single-month rate (2 of 8 = 25%)", () => {
    const k = getDashboard(ctx(), "1m", NOW).kpis[3];
    expect(k.label).toBe("Churn");
    expect(k.current).toBeCloseTo(25, 6);
  });

  it("12m: label 'Churn (avg / mo)' and mean over twelve months (zeros included)", () => {
    const k = getDashboard(ctx(), "12m", NOW).kpis[3];
    expect(k.label).toBe("Churn (avg / mo)");
    // Oct 2025..Sep 2026; months up to and including Jan 2026 have no base and are skipped: Jan..Sep = 9 months
    expect(k.current).toBeCloseTo((10 + 100 / 9 + 25) / 8, 6);
  });

  it("demo anchors: 3m/12m carry the avg label and a finite value; 1m keeps 3.1% -> 4.8%", () => {
    for (const [anchor, now] of ANCHORS) {
      const c = seedEvents(makeWorkspace(), generateDemoEvents(anchor));
      for (const k of ["3m", "12m"] as const) {
        const ch = getDashboard(c, k, now).kpis[3];
        expect(ch.label).toBe("Churn (avg / mo)");
        expect(Number.isFinite(ch.current!)).toBe(true);
      }
      expect(getDashboard(c, "1m", now).kpis[3].label).toBe("Churn");
    }
  });
});

describe("SLICE-2 round 2 acceptance: Other row flag (D5)", () => {
  it("only the aggregate is isOther, even when a real product is literally named 'Other'", () => {
    const rows: Ev[] = [];
    const prices: Record<string, number> = { Other: 90_00, A: 80_00, B: 70_00, C: 60_00, D: 50_00, E: 40_00, F: 30_00 };
    Object.entries(prices).forEach(([p, c], i) => rows.push(ev({ date: "2026-09-03", customerId: `c${i}`, type: "new", product: p, amountCents: c })));
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", NOW);
    expect(d.topProducts).toHaveLength(6);
    expect(d.topProducts.filter((p) => p.isOther)).toHaveLength(1);
    expect(d.topProducts.at(-1)!.isOther).toBe(true);
    const real = d.topProducts.find((p) => p.name === "Other" && !p.isOther);
    expect(real?.revenueCents).toBe(90_00);
  });

  it("with 5 or fewer products there is no aggregate row", () => {
    const rows = ["A", "B", "C"].map((p, i) => ev({ date: "2026-09-03", customerId: `c${i}`, type: "new", product: p }));
    const d = getDashboard(seedEvents(makeWorkspace(), rows), "1m", NOW);
    expect(d.topProducts.some((p) => p.isOther)).toBe(false);
  });
});
