import { latestCompleteMonth, monthStart, todayIn } from "@/server/domain/dates";
import { forecastRevenue, type Forecast } from "@/server/domain/forecast";
import { activeAt, avgMonthlyChurn, changePct, churn, conversion, monthlyRevenue, monthRanges, mrrAt, pointsChange, revenue, topProducts, type ProductRow } from "@/server/domain/metrics";
import { resolvePeriod, type PeriodKey } from "@/server/domain/period";
import { loadLedger } from "./data";
import type { Ctx } from "@/server/context";

export type KpiKey = "revenue" | "mrr" | "customers" | "churn" | "conversion";
export type Kpi = {
  key: KpiKey;
  label: string;
  kind: "money" | "count" | "rate";
  avgMonthly?: true; // churn over a multi-month period: current/previous are mean monthly rates (label says "avg / mo")
  current: number | null;
  previous: number | null;
  change: number | null; // pct for money/count, points for rate
  goodWhenUp: boolean;
  spark: { month: string; value: number | null }[]; // last 12 complete months; null before the first data month
  href: string; // SLICE-3
};

export type DashboardData = {
  empty: boolean;
  isDemo: boolean;
  hasData: boolean;
  period: { key: PeriodKey; label: string; prevLabel: string };
  dataEndsOn: string | null;
  stale: boolean;
  kpis: Kpi[];
  trend: { month: string; revenueCents: number }[];
  forecast: Forecast;
  topProducts: (ProductRow & { href?: string })[];
  countries: { code: string; name: string; numeric: string | null; revenueCents: number; sharePct: number; changePct: number | null; href: string }[];
};

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;

export function getDashboard(ctx: Ctx, periodKey: PeriodKey, now: Date): DashboardData {
  const ledger = loadLedger(ctx);
  const today = todayIn(ctx.timezone, now);
  const p = resolvePeriod(periodKey, today);
  const hasData = ledger.firstDate !== null;
  const lastMonth = latestCompleteMonth(today);
  const firstMonth = hasData ? ledger.firstDate!.slice(0, 7) : null;

  // Last 12 complete months (sparklines + trend); months before the first event carry no value.
  const last12 = monthRanges(lastMonth, 12);
  const live = (m: { month: string }) => firstMonth !== null && m.month >= firstMonth;
  const rev12 = monthlyRevenue(ledger, last12.map((m) => m.month));
  const spark = (value: (m: { month: string; start: string; end: string }, i: number) => number | null) =>
    last12.map((m, i) => ({ month: m.month, value: live(m) ? value(m, i) : null }));

  const kpi = (k: Omit<Kpi, "change" | "spark" | "href">, sp: Kpi["spark"]): Kpi => ({
    ...k,
    change: k.kind === "rate" ? pointsChange(k.current, k.previous) : changePct(k.current, k.previous),
    spark: sp,
    href: "",
  });
  const avg = p.months.length > 1;
  const cur = p.cur;
  const prev = p.prev;

  // Forecast series: first month with any event .. latest complete month, last 36 at most.
  let forecast: Forecast = forecastRevenue([]);
  if (firstMonth !== null && firstMonth <= lastMonth) {
    const n = Math.min(36, monthIndex(lastMonth) - monthIndex(firstMonth) + 1);
    const months = monthRanges(lastMonth, n).map((m) => m.month);
    const cents = monthlyRevenue(ledger, months);
    forecast = forecastRevenue(months.map((month, i) => ({ month, cents: cents[i] })));
  }

  return {
    empty: !hasData,
    isDemo: ctx.isDemo,
    hasData,
    period: { key: periodKey, label: p.label, prevLabel: p.prevLabel },
    dataEndsOn: ledger.lastDate,
    stale: hasData && ledger.lastDate! < monthStart(lastMonth),
    kpis: [
      kpi({ key: "revenue", label: "Revenue", kind: "money", goodWhenUp: true, current: revenue(ledger, cur), previous: revenue(ledger, prev) }, spark((_, i) => rev12[i])),
      kpi({ key: "mrr", label: "MRR", kind: "money", goodWhenUp: true, current: mrrAt(ledger, cur.end), previous: mrrAt(ledger, prev.end) }, spark((m) => mrrAt(ledger, m.end))),
      kpi({ key: "customers", label: "Customers", kind: "count", goodWhenUp: true, current: activeAt(ledger, cur.end), previous: activeAt(ledger, prev.end) }, spark((m) => activeAt(ledger, m.end))),
      kpi(
        { key: "churn", label: avg ? "Churn (avg / mo)" : "Churn", kind: "rate", goodWhenUp: false, current: avgMonthlyChurn(ledger, cur), previous: avgMonthlyChurn(ledger, prev), ...(avg && { avgMonthly: true as const }) },
        spark((m) => churn(ledger, m).rate),
      ),
      kpi({ key: "conversion", label: "Conversion", kind: "rate", goodWhenUp: true, current: conversion(ledger, cur).rate, previous: conversion(ledger, prev).rate }, spark((m) => conversion(ledger, m).rate)),
    ],
    trend: last12.flatMap((m, i) => (live(m) ? [{ month: m.month, revenueCents: rev12[i] }] : [])),
    forecast,
    topProducts: topProducts(ledger, cur, prev, 5), // href: left unset until SLICE-3/4 add drill-down links
    countries: [], // SLICE-4
  };
}
