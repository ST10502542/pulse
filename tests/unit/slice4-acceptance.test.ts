// SLICE-4 acceptance (drill-down + geography). Expected numbers are recomputed here from RAW events with a local simulation
// (no metrics.ts, no breakdown code) and compared with the public getBreakdown / getCustomerList / getDashboard services.
import { describe, expect, it } from "vitest";
import { parseReportParams } from "@/lib/report-params";
import type { Ev } from "@/server/domain/metrics";
import { generateDemoEvents } from "@/server/seed/generator";
import { getBreakdown, getCustomerList } from "@/server/services/breakdown";
import { getDashboard } from "@/server/services/dashboard";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z"); // latest complete month = 2026-09
const P = (q: Record<string, string>) => parseReportParams(q);
const WIN = {
  "1m": { cur: ["2026-09-01", "2026-09-30"], prev: ["2026-08-01", "2026-08-31"] },
  "3m": { cur: ["2026-07-01", "2026-09-30"], prev: ["2026-04-01", "2026-06-30"] },
  "12m": { cur: ["2025-10-01", "2026-09-30"], prev: ["2024-10-01", "2025-09-30"] },
} as const;
type Win = keyof typeof WIN;

// ---- raw simulation ---------------------------------------------------------------------------------------------------------------
const ORDER = { trial: 0, new: 1, renewal: 2, churn: 3 } as const;
const plus12 = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(day, new Date(Date.UTC(y + 1, m, 0)).getUTCDate())).padStart(2, "0")}`;
};
type St = { date: string; active: boolean; mrr: number; expires: string | null; e: Ev };
function simulate(events: Ev[]) {
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.customerId.localeCompare(b.customerId) || ORDER[a.type] - ORDER[b.type]);
  const hist = new Map<string, St[]>();
  const churned: Ev[] = [];
  for (const e of sorted) {
    const h = hist.get(e.customerId) ?? [];
    hist.set(e.customerId, h);
    const last = h.at(-1);
    const wasActive = !!last?.active && (last.expires === null || e.date <= last.expires);
    if (e.type === "trial") continue;
    if (e.type === "churn") {
      if (wasActive) {
        churned.push(e);
        h.push({ date: e.date, active: false, mrr: 0, expires: null, e });
      }
      continue;
    }
    const annual = e.billing === "annual";
    h.push({ date: e.date, active: true, mrr: annual ? Math.round(e.amountCents / 12) : e.amountCents, expires: annual ? plus12(e.date) : null, e });
  }
  const live = (d: string) => [...hist.values()].map((h) => h.filter((s) => s.date <= d).at(-1)).filter((s): s is St => !!s && s.active && (s.expires === null || d < s.expires));
  const inR = (d: string, [a, b]: readonly string[]) => d >= a && d <= b;
  return { hist, live, churned, inR };
}
const attr = (e: Ev, dim: "segment" | "product" | "country") => e[dim];

describe("breakdown totals recomputed from raw events (AC-S9-1, AC-S9-5)", () => {
  const raw = generateDemoEvents("2026-09");
  const sim = simulate(raw);
  const ctx = seedEvents(makeWorkspace(), raw);

  for (const period of ["1m", "3m", "12m"] as Win[])
    for (const dim of ["segment", "product", "country"] as const) {
      it(`revenue by ${dim} (${period}): every row and the headline equal raw sums`, () => {
        const b = getBreakdown(ctx, P({ metric: "revenue", dim, period }), NOW);
        const rev = (w: readonly string[], k?: string) =>
          raw.filter((e) => (e.type === "new" || e.type === "renewal") && sim.inR(e.date, w) && (k === undefined || attr(e, dim) === k)).reduce((s, e) => s + e.amountCents, 0);
        expect(b.headline.current).toBe(rev(WIN[period].cur));
        expect(b.headline.previous).toBe(rev(WIN[period].prev));
        let sum = 0;
        for (const r of b.rows) {
          expect(r.current, `${dim}=${r.key} current`).toBe(rev(WIN[period].cur, r.key));
          expect(r.previous, `${dim}=${r.key} previous`).toBe(rev(WIN[period].prev, r.key));
          sum += r.current;
        }
        expect(sum).toBe(b.headline.current);
        // no group with raw revenue is missing
        const keys = new Set(raw.filter((e) => (e.type === "new" || e.type === "renewal") && (sim.inR(e.date, WIN[period].cur) || sim.inR(e.date, WIN[period].prev))).map((e) => attr(e, dim)));
        expect(new Set(b.rows.map((r) => r.key))).toEqual(keys);
      });
    }

  it("a country's revenue (US, Germany) equals the raw sum; the dashboard country entry, ranked list and shares agree", () => {
    const d = getDashboard(ctx, "1m", NOW);
    const total = raw.filter((e) => (e.type === "new" || e.type === "renewal") && sim.inR(e.date, WIN["1m"].cur)).reduce((s, e) => s + e.amountCents, 0);
    for (const code of ["US", "DE", "SG"]) {
      const want = raw.filter((e) => (e.type === "new" || e.type === "renewal") && e.country === code && sim.inR(e.date, WIN["1m"].cur)).reduce((s, e) => s + e.amountCents, 0);
      const prev = raw.filter((e) => (e.type === "new" || e.type === "renewal") && e.country === code && sim.inR(e.date, WIN["1m"].prev)).reduce((s, e) => s + e.amountCents, 0);
      const c = d.countries.find((x) => x.code === code)!;
      expect(c.revenueCents).toBe(want);
      expect(c.sharePct).toBeCloseTo((want / total) * 100, 6);
      expect(c.changePct).toBeCloseTo(((want - prev) / prev) * 100, 6);
      // the country's link lands on a view whose headline is the same number
      const b = getBreakdown(ctx, P(Object.fromEntries(new URL(c.href, "http://x").searchParams)), NOW);
      expect(b.headline.current).toBe(want);
      expect(b.rows.reduce((s, r) => s + r.current, 0)).toBe(want);
    }
    const revs = d.countries.map((c) => c.revenueCents);
    expect(revs).toEqual([...revs].sort((a, b) => b - a)); // ranked
    expect(revs.reduce((s, n) => s + n, 0)).toBe(total); // every raw country appears (incl. SG, which has no map shape)
    expect(d.countries.reduce((s, c) => s + c.sharePct, 0)).toBeCloseTo(100, 6);
    expect(d.countries.every((c) => c.numeric === null || /^\d{3}$/.test(c.numeric))).toBe(true);
  });

  it("dashboard KPI revenue equals the unfiltered headline equals the raw sum (AC-S9-5)", () => {
    for (const period of ["1m", "3m", "12m"] as Win[]) {
      const kpi = getDashboard(ctx, period, NOW).kpis.find((k) => k.key === "revenue")!;
      const b = getBreakdown(ctx, P({ metric: "revenue", period }), NOW);
      const want = raw.filter((e) => (e.type === "new" || e.type === "renewal") && sim.inR(e.date, WIN[period].cur)).reduce((s, e) => s + e.amountCents, 0);
      expect([b.headline.current, kpi.current]).toEqual([want, want]);
    }
  });

  for (const period of ["1m", "3m"] as Win[])
    it(`acquisition, churn count, MRR and customers by segment/country (${period}) equal raw`, () => {
      const w = WIN[period];
      for (const dim of ["segment", "country"] as const) {
        const acq = getBreakdown(ctx, P({ metric: "acquisition", dim, period }), NOW);
        const ch = getBreakdown(ctx, P({ metric: "churn", dim, period }), NOW);
        const mrr = getBreakdown(ctx, P({ metric: "mrr", dim, period }), NOW);
        const cus = getBreakdown(ctx, P({ metric: "customers", dim, period }), NOW);
        const liveEnd = sim.live(w.cur[1]);
        expect(acq.headline.current).toBe(raw.filter((e) => e.type === "new" && sim.inR(e.date, w.cur)).length);
        expect(ch.headline.current).toBe(sim.churned.filter((e) => sim.inR(e.date, w.cur)).length);
        expect(mrr.headline.current).toBe(liveEnd.reduce((s, x) => s + x.mrr, 0));
        expect(cus.headline.current).toBe(liveEnd.length);
        for (const r of acq.rows) expect(r.current).toBe(raw.filter((e) => e.type === "new" && attr(e, dim) === r.key && sim.inR(e.date, w.cur)).length);
        for (const r of ch.rows) expect(r.current).toBe(sim.churned.filter((e) => attr(e, dim) === r.key && sim.inR(e.date, w.cur)).length);
        for (const r of mrr.rows) expect(r.current).toBe(liveEnd.filter((x) => attr(x.e, dim) === r.key).reduce((s, x) => s + x.mrr, 0));
        for (const r of cus.rows) expect(r.current).toBe(liveEnd.filter((x) => attr(x.e, dim) === r.key).length);
        for (const b of [acq, ch, mrr, cus]) expect(b.rows.reduce((s, r) => s + r.current, 0)).toBe(b.headline.current);
      }
    });

  it("by month: 3m revenue rows are the three raw months, in order", () => {
    const b = getBreakdown(ctx, P({ metric: "revenue", dim: "month", period: "3m" }), NOW);
    const m = (a: string, z: string) => raw.filter((e) => (e.type === "new" || e.type === "renewal") && e.date >= a && e.date <= z).reduce((s, e) => s + e.amountCents, 0);
    expect(b.rows.map((r) => r.current)).toEqual([m("2026-07-01", "2026-07-31"), m("2026-08-01", "2026-08-31"), m("2026-09-01", "2026-09-30")]);
    expect(b.rows.map((r) => r.previous)).toEqual([m("2026-04-01", "2026-04-30"), m("2026-05-01", "2026-05-31"), m("2026-06-01", "2026-06-30")]);
  });

  it("customer list (US revenue, 1m): ids, per-customer values, pagination and sorting equal raw", () => {
    const per = new Map<string, number>();
    for (const e of raw) if ((e.type === "new" || e.type === "renewal") && e.country === "US" && sim.inR(e.date, WIN["1m"].cur)) per.set(e.customerId, (per.get(e.customerId) ?? 0) + e.amountCents);
    const p = P({ metric: "revenue", country: "US", view: "customers" });
    const first = getCustomerList(ctx, p, NOW);
    expect(first.total).toBe(per.size);
    expect(first.pageCount).toBe(Math.ceil(per.size / 25));
    const seen: Record<string, number> = {};
    for (let page = 1; page <= first.pageCount; page++) {
      const l = getCustomerList(ctx, P({ metric: "revenue", country: "US", view: "customers", page: String(page) }), NOW);
      expect(l.rows.length).toBe(page < first.pageCount ? 25 : per.size - 25 * (first.pageCount - 1));
      for (const r of l.rows) {
        expect(seen[r.customerId]).toBeUndefined(); // no duplicates across pages
        seen[r.customerId] = r.value;
        expect(r.country).toBe("US");
        expect(["Active", "Churned"]).toContain(r.status);
      }
    }
    expect(Object.keys(seen).sort()).toEqual([...per.keys()].sort());
    for (const [id, v] of per) expect(seen[id]).toBe(v);
    expect(Object.values(seen).reduce((s, n) => s + n, 0)).toBe(getBreakdown(ctx, P({ metric: "revenue", country: "US" }), NOW).headline.current);
    // sort by value asc is non-decreasing; page beyond the end clamps
    const asc = getCustomerList(ctx, P({ metric: "revenue", country: "US", view: "customers", sort: "value", dir: "asc" }), NOW).rows.map((r) => r.value);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const far = getCustomerList(ctx, P({ metric: "revenue", country: "US", view: "customers", page: "99999" }), NOW);
    expect(far.page).toBe(first.pageCount);
    expect(far.rows.length).toBeGreaterThan(0);
    // active MRR at period end matches raw for each listed customer
    const liveEnd = new Map(sim.live("2026-09-30").map((s) => [s.e.customerId, s.mrr]));
    for (const id of Object.keys(seen)) {
      const row = getCustomerList(ctx, P({ metric: "revenue", country: "US", view: "customers", sort: "customerId", dir: "asc", page: "1" }), NOW).rows.find((r) => r.customerId === id);
      if (row) expect(row.mrrCents).toBe(liveEnd.get(id) ?? 0);
    }
  });
});

describe("tenant isolation of /reports data and customer list (AC-S9, security)", () => {
  const A = seedEvents(makeWorkspace(), [
    ev({ date: "2026-09-10", customerId: "A-1", type: "new", country: "US", product: "Starter", amountCents: 10_000 }),
    ev({ date: "2026-08-10", customerId: "A-1", type: "new", country: "US", product: "Starter", amountCents: 10_000 }),
  ]);
  const B = seedEvents(makeWorkspace(), [
    ev({ date: "2026-09-12", customerId: "B-SECRET-1", type: "new", country: "FR", product: "SecretProduct", segment: "Enterprise", amountCents: 999_900 }),
    ev({ date: "2026-09-13", customerId: "B-SECRET-2", type: "new", country: "FR", product: "SecretProduct", segment: "Enterprise", amountCents: 999_900 }),
  ]);

  it("workspace A never sees B's customers, countries, products or money, whatever the params", () => {
    const blobs: string[] = [];
    for (const metric of ["revenue", "mrr", "customers", "churn", "acquisition"])
      for (const dim of ["segment", "product", "country", "month"])
        for (const view of ["breakdown", "customers"])
          blobs.push(JSON.stringify([getBreakdown(A, P({ metric, dim }), NOW), getCustomerList(A, P({ metric, dim, view }), NOW)]));
    const all = blobs.join("\n");
    for (const needle of ["B-SECRET", "SecretProduct", "999900", "France", '"FR"']) expect(all).not.toContain(needle);
  });

  it("B's identifiers passed as filter / customer params yield an empty result in A, and a real one in B", () => {
    // param tries: B's product & country as filters, a customer id in unknown params (ignored)
    const bad = P({ product: "SecretProduct", country: "FR", customer: "B-SECRET-1", customerId: "B-SECRET-1", workspace: B.workspaceId, workspaceId: B.workspaceId, view: "customers" });
    expect(getBreakdown(A, bad, NOW)).toMatchObject({ empty: true, rows: [] });
    const l = getCustomerList(A, bad, NOW);
    expect(l.rows).toEqual([]);
    expect(l.total).toBe(0);
    expect(JSON.stringify(l)).not.toContain("B-SECRET");
    // same params in B work, so the emptiness in A is isolation and not a broken query
    const lb = getCustomerList(B, bad, NOW);
    expect(lb.rows.map((r) => r.customerId).sort()).toEqual(["B-SECRET-1", "B-SECRET-2"]);
  });

  it("a foreign ctx.workspaceId is the only way in: B's list shows only B's customers", () => {
    const lb = getCustomerList(B, P({ view: "customers" }), NOW);
    expect(lb.rows.every((r) => r.customerId.startsWith("B-"))).toBe(true);
    const la = getCustomerList(A, P({ view: "customers" }), NOW);
    expect(la.rows.map((r) => r.customerId)).toEqual(["A-1"]);
  });

  it("dashboard countries are tenant-scoped too", () => {
    expect(getDashboard(A, "1m", NOW).countries.map((c) => c.code)).toEqual(["US"]);
    expect(getDashboard(B, "1m", NOW).countries.map((c) => c.code)).toEqual(["FR"]);
  });
});

describe("param validation (AC-S9-8)", () => {
  const ctx = seedEvents(makeWorkspace(), generateDemoEvents("2026-09"));
  const hostile = [
    { metric: "'; DROP TABLE event;--", dim: "<img src=x onerror=1>", period: "999", segment: "../../etc/passwd", product: "x".repeat(500), country: "ZZZZ", sort: "constructor", dir: "sideways", page: "-5", view: "all" },
    { page: "1e9", country: "u s", sort: "__proto__", product: "   " },
    { metric: ["mrr", "churn"] as unknown as string, dim: ["month"] as unknown as string },
    { page: "0.5", country: "xx", segment: "enterprise" }, // lowercase segment is not canonical -> dropped
  ];
  for (const [i, q] of hostile.entries())
    it(`hostile query #${i} never throws and falls back to safe values`, () => {
      const p = parseReportParams(q);
      expect(p.page).toBeGreaterThanOrEqual(1);
      expect(() => getBreakdown(ctx, p, NOW)).not.toThrow();
      expect(() => getCustomerList(ctx, { ...p, view: "customers" }, NOW)).not.toThrow();
      const l = getCustomerList(ctx, { ...p, view: "customers" }, NOW);
      expect(l.page).toBeGreaterThanOrEqual(1);
      expect(l.page).toBeLessThanOrEqual(l.pageCount);
    });

  it("invalid values equal the defaults; valid ones are kept", () => {
    expect(getBreakdown(ctx, P({ metric: "nope", dim: "nope", period: "nope", segment: "nope", country: "nope" }), NOW)).toEqual(getBreakdown(ctx, P({}), NOW));
    expect(P({ country: "de" }).country).toBe("DE"); // case-insensitive country
    expect(P({ segment: "Enterprise", metric: "churn", dim: "month", period: "12m" })).toMatchObject({ segment: "Enterprise", metric: "churn", dim: "month", period: "12m" });
  });

  it("no-data filter combination is the empty state, with a way out (AC-S9-7)", () => {
    const b = getBreakdown(ctx, P({ segment: "SMB", product: "Enterprise Suite", country: "SG" }), NOW);
    expect(b.empty).toBe(true);
    expect(b.hasData).toBe(true);
    expect(b.filters.map((f) => f.key)).toEqual(["segment", "product", "country"]);
    for (const f of b.filters) expect(f.removeHref.startsWith("/reports")).toBe(true);
  });
});

describe("performance on a 150k-event ledger (reported, loose bound)", () => {
  it("getBreakdown timing", () => {
    const base = generateDemoEvents("2026-09");
    const rows: Ev[] = [];
    for (let c = 0; rows.length < 150_000; c++) for (const e of base) if (rows.length < 150_000) rows.push({ ...e, customerId: `${e.customerId}-x${c}` });
    const big = seedEvents(makeWorkspace(), rows);
    const t = (f: () => unknown) => {
      const s = performance.now();
      f();
      return Math.round(performance.now() - s);
    };
    const out: Record<string, number> = { events: rows.length };
    out.firstCall_incl_ledger_load_ms = t(() => getBreakdown(big, P({ metric: "revenue", dim: "segment" }), NOW));
    for (const metric of ["revenue", "mrr", "customers", "churn", "acquisition"]) for (const dim of ["segment", "country", "month"]) out[`${metric}/${dim}/12m ms`] = t(() => getBreakdown(big, P({ metric, dim, period: "12m" }), NOW));
    out.customerList_mrr_12m_ms = t(() => getCustomerList(big, P({ metric: "mrr", view: "customers", period: "12m" }), NOW));
    console.log("PERF " + JSON.stringify(out));
    expect(Math.max(...Object.values(out).slice(1))).toBeLessThan(5000);
  }, 120_000);

  it("churn breakdowns stay under 300 ms warm", () => {
    const base = generateDemoEvents("2026-09");
    const rows: Ev[] = [];
    for (let c = 0; rows.length < 150_000; c++) for (const e of base) if (rows.length < 150_000) rows.push({ ...e, customerId: `${e.customerId}-x${c}` });
    const big = seedEvents(makeWorkspace(), rows);
    getBreakdown(big, P({ metric: "revenue", dim: "segment" }), NOW); // loads + caches the ledger (setup, not measured)
    for (const dim of ["product", "segment", "country", "month"]) {
      const q = P({ metric: "churn", dim, period: "12m" });
      getBreakdown(big, q, NOW);
      // fastest of 3 warm calls: a GC pause or load spike on one call is not a regression
      const times = [0, 1, 2].map(() => {
        const s = performance.now();
        getBreakdown(big, q, NOW);
        return performance.now() - s;
      });
      expect(Math.min(...times), `churn/${dim}`).toBeLessThan(300);
    }
  }, 120_000);
});
