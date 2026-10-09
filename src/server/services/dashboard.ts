import { latestCompleteMonth, monthStart, todayIn } from "@/server/domain/dates";
import { activeAt, changePct, churn, conversion, mrrAt, pointsChange, revenue } from "@/server/domain/metrics";
import { resolvePeriod, type PeriodKey } from "@/server/domain/period";
import { loadLedger } from "./data";
import type { Ctx } from "@/server/context";

export type KpiKey = "revenue" | "mrr" | "customers" | "churn" | "conversion";
export type Kpi = {
  key: KpiKey;
  label: string;
  kind: "money" | "count" | "rate";
  current: number | null;
  previous: number | null;
  change: number | null; // pct for money/count, points for rate
  goodWhenUp: boolean;
  spark: { month: string; value: number | null }[]; // SLICE-2
  href: string; // SLICE-3
};

/** SLICE-1 subset of DashboardData: KPIs only. Later slices fill the empty arrays. */
export type DashboardData = {
  empty: boolean;
  isDemo: boolean;
  hasData: boolean;
  period: { key: PeriodKey; label: string; prevLabel: string };
  dataEndsOn: string | null;
  stale: boolean;
  kpis: Kpi[];
  trend: { month: string; revenueCents: number }[];
  forecast: { ok: true; points: { month: string; cents: number; lowCents: number; highCents: number }[] } | { ok: false; reason: string };
  topProducts: { name: string; revenueCents: number; sharePct: number; changePct: number | null; href?: string }[];
  countries: { code: string; name: string; numeric: string | null; revenueCents: number; sharePct: number; changePct: number | null; href: string }[];
};

export function getDashboard(ctx: Ctx, periodKey: PeriodKey, now: Date): DashboardData {
  const ledger = loadLedger(ctx);
  const today = todayIn(ctx.timezone, now);
  const p = resolvePeriod(periodKey, today);
  const hasData = ledger.firstDate !== null;
  const kpi = (k: Omit<Kpi, "change" | "spark" | "href">): Kpi => ({
    ...k,
    change: k.kind === "rate" ? pointsChange(k.current, k.previous) : changePct(k.current, k.previous),
    spark: [],
    href: "",
  });
  const cur = p.cur;
  const prev = p.prev;
  return {
    empty: !hasData,
    isDemo: ctx.isDemo,
    hasData,
    period: { key: periodKey, label: p.label, prevLabel: p.prevLabel },
    dataEndsOn: ledger.lastDate,
    stale: hasData && ledger.lastDate! < monthStart(latestCompleteMonth(today)),
    kpis: [
      kpi({ key: "revenue", label: "Revenue", kind: "money", goodWhenUp: true, current: revenue(ledger, cur), previous: revenue(ledger, prev) }),
      kpi({ key: "mrr", label: "MRR", kind: "money", goodWhenUp: true, current: mrrAt(ledger, cur.end), previous: mrrAt(ledger, prev.end) }),
      kpi({ key: "customers", label: "Customers", kind: "count", goodWhenUp: true, current: activeAt(ledger, cur.end), previous: activeAt(ledger, prev.end) }),
      kpi({ key: "churn", label: "Churn", kind: "rate", goodWhenUp: false, current: churn(ledger, cur).rate, previous: churn(ledger, prev).rate }),
      kpi({ key: "conversion", label: "Conversion", kind: "rate", goodWhenUp: true, current: conversion(ledger, cur).rate, previous: conversion(ledger, prev).rate }),
    ],
    trend: [],
    forecast: { ok: false, reason: "Forecast needs at least 6 months of data." },
    topProducts: [],
    countries: [],
  };
}
