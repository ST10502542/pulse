import type { DashboardData } from "@/server/services/dashboard";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09" -> "Sep 2026" */
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

/** Axis tick: "Sep", with a short year ("Oct '25") on the first tick and on every January. */
export const monthTick = (m: string, first: boolean) => {
  const abbr = MONTHS[Number(m.slice(5)) - 1];
  return first || m.endsWith("-01") ? `${abbr} '${m.slice(2, 4)}` : abbr;
};

export type TrendRow = {
  month: string;
  actual: number | null;
  forecast: number | null; // the last actual month repeats here so the dashed line starts where the solid one ends
  band: [number, number] | null;
  isForecast: boolean;
  vsPrev: number | null; // actual months: % change vs the previous month
  prevMonth: string | null;
};

/** Actual months followed by forecast months (none when the forecast is unavailable). */
export function buildTrendRows(trend: DashboardData["trend"], forecast: DashboardData["forecast"]): TrendRow[] {
  const rows: TrendRow[] = trend.map((t, i) => {
    const prev = i > 0 ? trend[i - 1] : null;
    const vsPrev = prev && prev.revenueCents > 0 ? ((t.revenueCents - prev.revenueCents) / prev.revenueCents) * 100 : null;
    return { month: t.month, actual: t.revenueCents, forecast: null, band: null, isForecast: false, vsPrev, prevMonth: prev?.month ?? null };
  });
  if (!forecast.ok || rows.length === 0) return rows;
  const last = rows[rows.length - 1];
  last.forecast = last.actual;
  last.band = [last.actual!, last.actual!];
  for (const p of forecast.points) {
    rows.push({ month: p.month, actual: null, forecast: p.cents, band: [p.lowCents, p.highCents], isForecast: true, vsPrev: null, prevMonth: null });
  }
  return rows;
}

/** Months of the selected period shown as the shaded span; 12m covers the whole chart so nothing is shaded. */
export const PERIOD_MONTHS = { "1m": 1, "3m": 3 } as const;
