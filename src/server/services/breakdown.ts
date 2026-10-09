// Drill-down reporting (/reports). Every number comes from the definitions in domain/metrics.ts (contributions, avgChurnRates,
// avgMonthlyChurn, customerMrrAt); this file only groups, sorts and pages them.
import { countryName } from "@/lib/countries";
import { reportHref, type ReportParams } from "@/lib/report-params";
import { addMonths, monthEnd, monthStart, todayIn } from "@/server/domain/dates";
import {
  avgChurnRates,
  avgMonthlyChurn,
  changePct,
  contributions,
  customerMrrAt,
  isActiveAt,
  pointsChange,
  type Attrs,
  type Contribution,
  type Filters,
  type Ledger,
  type Range,
} from "@/server/domain/metrics";
import { monthLabel, resolvePeriod } from "@/server/domain/period";
import { loadLedger } from "./data";
import type { Ctx } from "@/server/context";

type Dim = ReportParams["dim"];
type GroupDim = Exclude<Dim, "month">;
const NEXT_ORDER: GroupDim[] = ["segment", "product", "country"];
export const PAGE_SIZE = 25;

export type Unit = "money" | "count";
export type RateCell = { current: number | null; previous: number | null; change: number | null }; // percent; change in points
export type BreakdownRow = { key: string; label: string; current: number; previous: number; change: number | null; rate?: RateCell; href?: string };
export type Breakdown = {
  empty: boolean; // no row has a value in either period (filtered to nothing, or no data)
  hasData: boolean; // the workspace has any events
  metric: ReportParams["metric"];
  dim: Dim;
  unit: Unit; // money = integer cents, count = integer
  period: { key: ReportParams["period"]; label: string; prevLabel: string };
  headline: { current: number; previous: number; change: number | null; rate?: RateCell };
  rows: BreakdownRow[];
  filters: { key: GroupDim; value: string; label: string; removeHref: string }[];
  nextDim: Dim | "customers";
};

const unitOf = (metric: ReportParams["metric"]): Unit => (metric === "revenue" || metric === "mrr" ? "money" : "count");
const sum = (c: Contribution[]) => c.reduce((n, x) => n + x.value, 0);
const filtersOf = (p: ReportParams): Filters => ({ segment: p.segment, product: p.product, country: p.country });
const keyOf = (dim: GroupDim) => (a: Attrs) => a[dim];
const labelOf = (dim: Dim, key: string) => (dim === "country" ? countryName(key) : dim === "month" ? monthLabel(key) : key);
const cmp = (a: string, b: string) => a.localeCompare(b, "en");

/** Next level after drilling into `dim`: the first of segment -> product -> country that is neither filtered nor current; else the customer list. */
function nextDimOf(p: ReportParams): Dim | "customers" {
  return NEXT_ORDER.find((d) => d !== p.dim && p[d] === undefined) ?? "customers";
}

function periodRanges(p: ReportParams, today: string) {
  const period = resolvePeriod(p.period, today);
  return { period, cur: period.cur, prev: period.prev };
}

/** Rate of a churn breakdown: same average-monthly definition as the dashboard KPI (avgMonthlyChurn), restricted to the filters. */
function headlineRate(l: Ledger, cur: Range, prev: Range, f: Filters): RateCell {
  const unfiltered = !f.segment && !f.product && !f.country;
  const one = (r: Range) => (unfiltered ? avgMonthlyChurn(l, r) : (avgChurnRates(l, r, () => "", f).get("") ?? null));
  const [current, previous] = [one(cur), one(prev)];
  return { current, previous, change: pointsChange(current, previous) };
}

const SORTS = new Set(["label", "current", "previous", "change", "rate"]);

export function getBreakdown(ctx: Ctx, p: ReportParams, now: Date): Breakdown {
  const l = loadLedger(ctx);
  const { period, cur, prev } = periodRanges(p, todayIn(ctx.timezone, now));
  const f = filtersOf(p);
  const next = nextDimOf(p);
  const isChurn = p.metric === "churn";
  const nextView = next === "customers";

  let rows: BreakdownRow[];
  if (p.dim === "month") {
    const n = period.months.length;
    rows = period.months.map((m) => {
      const [c, q] = [m, addMonths(m, -n)];
      const at = (month: string): Range => ({ start: monthStart(month), end: monthEnd(month) });
      const [current, previous] = [sum(contributions(l, p.metric, at(c), f)), sum(contributions(l, p.metric, at(q), f))];
      const row: BreakdownRow = { key: m, label: monthLabel(m), current, previous, change: changePct(current, previous) };
      if (isChurn) {
        const [rc, rq] = [avgChurnRates(l, at(c), () => "", f).get("") ?? null, avgChurnRates(l, at(q), () => "", f).get("") ?? null];
        row.rate = { current: rc, previous: rq, change: pointsChange(rc, rq) };
      }
      return row;
    });
  } else {
    const dim: GroupDim = p.dim;
    const group = (r: Range) => {
      const m = new Map<string, number>();
      for (const c of contributions(l, p.metric, r, f)) m.set(c.attrs[dim], (m.get(c.attrs[dim]) ?? 0) + c.value);
      return m;
    };
    const [cm, pm] = [group(cur), group(prev)];
    const rates = isChurn ? [avgChurnRates(l, cur, keyOf(dim), f), avgChurnRates(l, prev, keyOf(dim), f)] : null;
    rows = [...new Set([...cm.keys(), ...pm.keys()])].map((key) => {
      const [current, previous] = [cm.get(key) ?? 0, pm.get(key) ?? 0];
      const row: BreakdownRow = { key, label: labelOf(dim, key), current, previous, change: changePct(current, previous) };
      if (rates) {
        const [rc, rq] = [rates[0].get(key) ?? null, rates[1].get(key) ?? null];
        row.rate = { current: rc, previous: rq, change: pointsChange(rc, rq) };
      }
      row.href = reportHref({ ...p, [dim]: key, dim: nextView ? p.dim : next, view: nextView ? "customers" : "breakdown", sort: undefined, page: 1 } as Partial<ReportParams>);
      return row;
    });
  }

  // Sorting: any known column via ?sort&dir; default is chronological for months, otherwise largest current first.
  const dir = p.dir === "asc" ? 1 : -1;
  const by = p.sort && SORTS.has(p.sort) ? p.sort : null;
  const num = (r: BreakdownRow) => (by === "rate" ? r.rate?.current : by === "change" ? r.change : by === "previous" ? r.previous : r.current);
  rows.sort((a, b) => {
    if (by === "label") return dir * cmp(a.label, b.label) || cmp(a.key, b.key);
    if (by) {
      const [x, y] = [num(a), num(b)];
      if (x == null || y == null) return x == null && y == null ? cmp(a.label, b.label) : x == null ? 1 : -1; // nulls last
      return dir * (x - y) || cmp(a.label, b.label);
    }
    return p.dim === "month" ? cmp(a.key, b.key) : b.current - a.current || cmp(a.label, b.label);
  });

  const [hc, hp] = [sum(contributions(l, p.metric, cur, f)), sum(contributions(l, p.metric, prev, f))];
  return {
    empty: rows.every((r) => r.current === 0 && r.previous === 0) && hc === 0 && hp === 0,
    hasData: l.firstDate !== null,
    metric: p.metric,
    dim: p.dim,
    unit: unitOf(p.metric),
    period: { key: p.period, label: period.label, prevLabel: period.prevLabel },
    headline: { current: hc, previous: hp, change: changePct(hc, hp), ...(isChurn && { rate: headlineRate(l, cur, prev, f) }) },
    rows,
    filters: NEXT_ORDER.flatMap((key) => {
      const value = p[key];
      return value === undefined ? [] : [{ key, value, label: `${key === "segment" ? "Segment" : key === "product" ? "Product" : "Country"}: ${labelOf(key, value)}`, removeHref: reportHref({ ...p, [key]: undefined, page: 1 }) }];
    }),
    nextDim: next,
  };
}

export type CustomerRow = { customerId: string; segment: string; product: string; country: string; mrrCents: number; status: "Active" | "Churned"; value: number };
export type CustomerList = { empty: boolean; metric: ReportParams["metric"]; unit: Unit; period: Breakdown["period"]; rows: CustomerRow[]; total: number; page: number; pageCount: number };

const CUSTOMER_SORTS: Record<string, (r: CustomerRow) => string | number> = {
  customerId: (r) => r.customerId,
  segment: (r) => r.segment,
  product: (r) => r.product,
  country: (r) => r.country,
  mrr: (r) => r.mrrCents,
  status: (r) => r.status,
  value: (r) => r.value,
};

/** The customers that make up the metric under the filters (one row per customer; value = their share of the headline). 25 per page. */
export function getCustomerList(ctx: Ctx, p: ReportParams, now: Date): CustomerList {
  const l = loadLedger(ctx);
  const { period, cur } = periodRanges(p, todayIn(ctx.timezone, now));
  const byCustomer = new Map<string, { attrs: Attrs; value: number }>();
  for (const c of contributions(l, p.metric, cur, filtersOf(p))) {
    const hit = byCustomer.get(c.customerId);
    byCustomer.set(c.customerId, { attrs: c.attrs, value: (hit?.value ?? 0) + c.value }); // attrs of the latest matching row
  }
  const all: CustomerRow[] = [...byCustomer].map(([customerId, v]) => ({
    customerId,
    segment: v.attrs.segment,
    product: v.attrs.product,
    country: v.attrs.country,
    mrrCents: customerMrrAt(l, customerId, cur.end),
    status: isActiveAt(l, customerId, cur.end) ? "Active" : "Churned",
    value: v.value,
  }));

  const get = p.sort && Object.hasOwn(CUSTOMER_SORTS, p.sort) ? CUSTOMER_SORTS[p.sort] : undefined;
  const dir = p.dir === "asc" ? 1 : -1;
  all.sort((a, b) => {
    if (get) {
      const [x, y] = [get(a), get(b)];
      const c = typeof x === "number" && typeof y === "number" ? x - y : cmp(String(x), String(y));
      if (c) return dir * c;
    } else if (a.value !== b.value) return b.value - a.value;
    return cmp(a.customerId, b.customerId);
  });

  const pageCount = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const page = Math.min(p.page, pageCount);
  return {
    empty: all.length === 0,
    metric: p.metric,
    unit: unitOf(p.metric),
    period: { key: p.period, label: period.label, prevLabel: period.prevLabel },
    rows: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: all.length,
    page,
    pageCount,
  };
}
