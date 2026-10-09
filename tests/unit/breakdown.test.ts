import { describe, expect, it } from "vitest";
import { DIMS, METRICS, parseReportParams, reportHref, type ReportParams } from "@/lib/report-params";
import { acquisitions } from "@/server/domain/metrics";
import { resolvePeriod } from "@/server/domain/period";
import { generateDemoEvents } from "@/server/seed/generator";
import { getBreakdown, getCustomerList, PAGE_SIZE } from "@/server/services/breakdown";
import { getDashboard } from "@/server/services/dashboard";
import { loadLedger } from "@/server/services/data";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");
const ctx = seedEvents(makeWorkspace(), generateDemoEvents("2026-09"));
const params = (q: Record<string, string>): ReportParams => parseReportParams(q);

describe("reconciliation (AC-S9-5)", () => {
  for (const metric of METRICS)
    for (const dim of DIMS)
      for (const period of ["1m", "3m", "12m"]) {
        it(`${metric} by ${dim} (${period}): rows add up to the headline`, () => {
          const b = getBreakdown(ctx, params({ metric, dim, period }), NOW);
          const snapshot = dim === "month" && (metric === "mrr" || metric === "customers"); // month-end snapshots: the last month is the headline
          const total = snapshot ? b.rows.at(-1)!.current : b.rows.reduce((n, r) => n + r.current, 0);
          const prevTotal = snapshot ? b.rows.at(-1)!.previous : b.rows.reduce((n, r) => n + r.previous, 0);
          expect(total).toBe(b.headline.current);
          expect(prevTotal).toBe(b.headline.previous);
          expect(b.headline.current).toBeGreaterThan(0);
        });
      }

  it("filtered headline still reconciles", () => {
    for (const metric of METRICS) {
      const b = getBreakdown(ctx, params({ metric, dim: "product", segment: "Enterprise", country: "US" }), NOW);
      expect(b.rows.reduce((n, r) => n + r.current, 0)).toBe(b.headline.current);
      const all = getBreakdown(ctx, params({ metric, dim: "product" }), NOW);
      expect(b.headline.current).toBeLessThanOrEqual(all.headline.current);
    }
  });

  it("unfiltered headline equals the dashboard KPI (all periods)", () => {
    for (const period of ["1m", "3m", "12m"] as const) {
      const d = getDashboard(ctx, period, NOW);
      const kpi = (k: string) => d.kpis.find((x) => x.key === k)!;
      for (const k of ["revenue", "mrr", "customers"] as const) {
        const b = getBreakdown(ctx, params({ metric: k, period }), NOW);
        expect([b.headline.current, b.headline.previous, b.headline.change]).toEqual([kpi(k).current, kpi(k).previous, kpi(k).change]);
      }
      const ch = getBreakdown(ctx, params({ metric: "churn", period }), NOW);
      expect(ch.headline.rate).toEqual({ current: kpi("churn").current, previous: kpi("churn").previous, change: kpi("churn").change });
      const p = resolvePeriod(period, "2026-10-09");
      const acq = getBreakdown(ctx, params({ metric: "acquisition", period }), NOW);
      expect(acq.headline.current).toBe(acquisitions(loadLedger(ctx), p.cur).total);
    }
  });

  it("the KPI hrefs and the planted churn story resolve to this view", () => {
    const d = getDashboard(ctx, "1m", NOW);
    for (const k of d.kpis) expect(getBreakdown(ctx, parseReportParams(Object.fromEntries(new URL(k.href, "http://x").searchParams)), NOW).empty).toBe(false);
    const b = getBreakdown(ctx, params({ metric: "churn", dim: "segment" }), NOW);
    expect(b.rows.every((r) => r.rate !== undefined)).toBe(true);
    expect(b.headline.rate!.current).toBeGreaterThan(b.headline.rate!.previous!);
  });

  it("dashboard countries are links that reconcile with the revenue breakdown", () => {
    const d = getDashboard(ctx, "1m", NOW);
    expect(d.countries.length).toBeGreaterThan(5);
    const us = d.countries.find((c) => c.code === "US")!;
    expect(us).toMatchObject({ name: "United States", numeric: "840" });
    const sg = d.countries.find((c) => c.code === "SG")!;
    expect(sg.name).toBe("Singapore");
    const b = getBreakdown(ctx, parseReportParams(Object.fromEntries(new URL(us.href, "http://x").searchParams)), NOW);
    expect(b.headline.current).toBe(us.revenueCents);
    expect(b.filters).toHaveLength(1);
  });
});

describe("next level and filters (AC-S9-2/3)", () => {
  it("clicking a row adds the filter and moves to the next dimension; the last level is the customer list", () => {
    const b = getBreakdown(ctx, params({ metric: "revenue", dim: "segment" }), NOW);
    const ent = b.rows.find((r) => r.key === "Enterprise")!;
    expect(ent.href).toBe("/reports?dim=product&segment=Enterprise");
    expect(b.nextDim).toBe("product");
    const b2 = getBreakdown(ctx, parseReportParams(Object.fromEntries(new URL(ent.href!, "http://x").searchParams)), NOW);
    expect(b2.filters).toEqual([{ key: "segment", value: "Enterprise", label: "Segment: Enterprise", removeHref: "/reports?dim=product" }]);
    expect(b2.nextDim).toBe("country");
    const b3 = getBreakdown(ctx, params({ segment: "Enterprise", product: "Enterprise Suite", dim: "country" }), NOW);
    expect(b3.nextDim).toBe("customers");
    expect(b3.rows[0].href).toContain("view=customers");
    expect(b3.rows[0].href).toContain("country=");
    // current dimension is skipped even when unfiltered: product -> segment first
    expect(getBreakdown(ctx, params({ dim: "product" }), NOW).nextDim).toBe("segment");
    expect(getBreakdown(ctx, params({ dim: "month" }), NOW).nextDim).toBe("segment");
  });

  it("month rows are not links; previous is the month at the same offset in the previous period", () => {
    const b = getBreakdown(ctx, params({ metric: "revenue", dim: "month", period: "3m" }), NOW);
    expect(b.rows.map((r) => r.key)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(b.rows.every((r) => r.href === undefined)).toBe(true);
    const ledgerRev = getBreakdown(ctx, params({ metric: "revenue", dim: "month", period: "1m" }), NOW).rows[0];
    expect(b.rows[2].current).toBe(ledgerRev.current);
    expect(b.rows[0].label).toBe("Jul 2026");
  });

  it("filter chips remove only their own filter", () => {
    const b = getBreakdown(ctx, params({ segment: "SMB", country: "US", dim: "product", period: "3m" }), NOW);
    expect(b.filters.map((f) => f.key)).toEqual(["segment", "country"]);
    expect(b.filters[0].removeHref).toBe("/reports?dim=product&period=3m&country=US");
    expect(b.filters[1].label).toBe("Country: United States");
  });

  it("invalid params are ignored and never throw (AC-S9-8)", () => {
    const b = getBreakdown(ctx, params({ metric: "x", dim: "y", period: "99y", segment: "<script>", country: "zzz", sort: "__proto__", page: "NaN" }), NOW);
    expect(b.metric).toBe("revenue");
    expect(b.filters).toEqual([]);
    expect(b.headline.current).toBeGreaterThan(0);
  });

  it("a filter combination with no data is empty (AC-S9-7)", () => {
    const b = getBreakdown(ctx, params({ product: "Does Not Exist" }), NOW);
    expect(b).toMatchObject({ empty: true, hasData: true, rows: [] });
    expect(b.headline).toMatchObject({ current: 0, previous: 0, change: null });
    expect(getCustomerList(ctx, params({ product: "Does Not Exist", view: "customers" }), NOW)).toMatchObject({ empty: true, total: 0, page: 1, pageCount: 1, rows: [] });
  });

  it("sorts breakdown rows by any column", () => {
    const asc = getBreakdown(ctx, params({ dim: "country", sort: "current", dir: "asc" }), NOW).rows.map((r) => r.current);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const byLabel = getBreakdown(ctx, params({ dim: "country", sort: "label", dir: "asc" }), NOW).rows.map((r) => r.label);
    expect(byLabel).toEqual([...byLabel].sort((a, b) => a.localeCompare(b, "en")));
    const def = getBreakdown(ctx, params({ dim: "country" }), NOW).rows.map((r) => r.current);
    expect(def).toEqual([...def].sort((a, b) => b - a));
  });
});

describe("customer list (AC-S9-3/4)", () => {
  const list = (q: Record<string, string>) => getCustomerList(ctx, params({ view: "customers", ...q }), NOW);

  it("lists individual customers whose values add up to the headline, for every metric", () => {
    for (const metric of METRICS) {
      const head = getBreakdown(ctx, params({ metric }), NOW).headline.current;
      const first = list({ metric });
      let sum = 0;
      for (let page = 1; page <= first.pageCount; page++) sum += list({ metric, page: String(page) }).rows.reduce((n, r) => n + r.value, 0);
      expect(sum, metric).toBe(head);
      if (metric === "customers") expect(first.total).toBe(head);
    }
  });

  it("row shape, 25 per page, clamped page, MRR at period end", () => {
    const a = list({ metric: "customers" });
    expect(a.rows).toHaveLength(PAGE_SIZE);
    expect(a.pageCount).toBe(Math.ceil(a.total / PAGE_SIZE));
    expect(a.rows[0]).toMatchObject({ status: "Active" });
    expect(a.rows[0].customerId).toMatch(/^CUS-/);
    expect(a.rows.every((r) => r.mrrCents > 0)).toBe(true);
    const last = list({ metric: "customers", page: "100000" });
    expect(last.page).toBe(a.pageCount);
    expect(last.rows.length).toBe(a.total - (a.pageCount - 1) * PAGE_SIZE);
  });

  it("sorts by any column, ignores unknown sort keys", () => {
    const mrr = list({ metric: "customers", sort: "mrr", dir: "desc" }).rows.map((r) => r.mrrCents);
    expect(mrr).toEqual([...mrr].sort((a, b) => b - a));
    const ids = list({ metric: "customers", sort: "customerId", dir: "asc" }).rows.map((r) => r.customerId);
    expect(ids).toEqual([...ids].sort());
    const seg = list({ metric: "customers", sort: "segment", dir: "asc" }).rows.map((r) => r.segment);
    expect(seg).toEqual([...seg].sort());
    expect(list({ metric: "customers", sort: "constructor" }).rows).toHaveLength(PAGE_SIZE);
    const def = list({ metric: "revenue" }).rows.map((r) => r.value);
    expect(def).toEqual([...def].sort((a, b) => b - a));
  });

  it("churned customers show status Churned; filters narrow the list", () => {
    const ch = list({ metric: "churn" });
    expect(ch.rows.some((r) => r.status === "Churned")).toBe(true);
    const ent = list({ metric: "customers", segment: "Enterprise" });
    expect(ent.total).toBeGreaterThan(0);
    expect(ent.rows.every((r) => r.segment === "Enterprise")).toBe(true);
    expect(ent.total).toBeLessThan(list({ metric: "customers" }).total);
  });
});

describe("edge cases and isolation", () => {
  it("empty workspace", () => {
    const e = makeWorkspace().ctx;
    expect(getBreakdown(e, params({}), NOW)).toMatchObject({ empty: true, hasData: false, rows: [] });
    expect(getCustomerList(e, params({ view: "customers" }), NOW).total).toBe(0);
  });

  it("hostile data names can't turn drill links into off-site or script URLs (security)", () => {
    const evil = ["//evil.example/x", "javascript:alert(1)", "https://evil.example", "a&dim=month#frag"];
    const w = seedEvents(makeWorkspace(), evil.map((product, i) => ev({ date: "2026-09-10", customerId: `E${i}`, type: "new", amountCents: 100, product })));
    const b = getBreakdown(w, params({ dim: "product" }), NOW);
    const hrefs = [...b.rows.map((r) => r.href!), ...getBreakdown(w, params({ product: evil[0] }), NOW).filters.map((f) => f.removeHref)];
    expect(b.rows).toHaveLength(evil.length);
    for (const h of hrefs) {
      expect(h).toMatch(/^\/reports(\?|$)/);
      expect(new URL(h, "http://app.local").origin).toBe("http://app.local");
    }
    // the name round-trips as a filter value, never as extra params
    const back = b.rows.map((r) => parseReportParams(Object.fromEntries(new URL(r.href!, "http://x").searchParams)).product);
    expect(back.sort()).toEqual([...evil].sort());
  });

  it("a workspace never sees another workspace's rows (AC-S1-9)", () => {
    const b = seedEvents(makeWorkspace(), [ev({ date: "2026-09-10", customerId: "ONLY-B", type: "new", amountCents: 12_345, country: "NZ" })]);
    const r = getBreakdown(b, params({ dim: "country" }), NOW);
    expect(r.rows.map((x) => x.key)).toEqual(["NZ"]);
    expect(r.headline.current).toBe(12_345);
    expect(getCustomerList(b, params({ view: "customers" }), NOW).rows.map((x) => x.customerId)).toEqual(["ONLY-B"]);
    expect(getCustomerList(ctx, params({ view: "customers", metric: "customers" }), NOW).rows.some((x) => x.customerId === "ONLY-B")).toBe(false);
  });

  it("churn rates use the filtered base; no base gives null; hrefs are valid report links", () => {
    const c = seedEvents(makeWorkspace(), [
      ev({ date: "2026-07-05", customerId: "A", type: "new", segment: "SMB" }),
      ev({ date: "2026-07-06", customerId: "B", type: "new", segment: "Enterprise" }),
      ev({ date: "2026-08-10", customerId: "A", type: "churn", segment: "SMB" }),
      ev({ date: "2026-09-10", customerId: "B", type: "churn", segment: "Enterprise" }),
    ]);
    const b = getBreakdown(c, params({ metric: "churn", dim: "segment", period: "3m" }), NOW);
    expect(b.headline.current).toBe(2);
    const smb = b.rows.find((r) => r.key === "SMB")!;
    // base 1 at Aug 1 (A active): churned 1 -> 100%; Jul base 0 and Sep base 0 are skipped
    expect(smb.rate!.current).toBe(100);
    expect(reportHref({ metric: "churn", dim: "segment" })).toBe("/reports?metric=churn");
    expect(b.rows.every((r) => r.href!.startsWith("/reports?"))).toBe(true);
  });
});
