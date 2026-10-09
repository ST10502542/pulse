// Revenue forecast. Pure and deterministic: >= 24 months -> additive Holt-Winters (season 12); 6..23 -> OLS line on the last <= 12 months.
import { addMonths } from "./dates";
import { monthRanges, monthlyRevenue, type Ledger } from "./metrics";

export type ForecastPoint = { month: string; cents: number; lowCents: number; highCents: number };
export type Forecast = { ok: true; points: ForecastPoint[] } | { ok: false; reason: string };

const MIN_MONTHS = 6;
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

function holtWinters(y: number[]) {
  const [alpha, beta, gamma] = [0.3, 0.1, 0.2];
  const n = y.length;
  // Deviation from the spec init (level = mean, season = y - level), which leaks the within-year trend into the seasonal terms
  // (about 3.6% error on a clean trend + season series): detrend the first year, and start the level one step before t = 0.
  const m0 = mean(y.slice(0, 12));
  let trend = (mean(y.slice(12, 24)) - m0) / 12;
  let level = m0 - 6.5 * trend;
  const season = y.slice(0, 12).map((v, i) => v - (m0 + (i - 5.5) * trend));
  let sse = 0;
  for (let t = 0; t < n; t++) {
    const s = season[t % 12];
    if (t >= 12) sse += (y[t] - (level + trend + s)) ** 2;
    const next = alpha * (y[t] - s) + (1 - alpha) * (level + trend);
    trend = beta * (next - level) + (1 - beta) * trend;
    season[t % 12] = gamma * (y[t] - next) + (1 - gamma) * s;
    level = next;
  }
  const sigma = Math.sqrt(sse / (n - 12));
  return { sigma, at: (k: number) => level + k * trend + season[(n + k - 1) % 12] };
}

function ols(y: number[]) {
  const m = y.length;
  const xm = (m - 1) / 2;
  const ym = mean(y);
  let sxy = 0;
  let sxx = 0;
  y.forEach((v, x) => {
    sxy += (x - xm) * (v - ym);
    sxx += (x - xm) ** 2;
  });
  const slope = sxy / sxx;
  const icpt = ym - slope * xm;
  const sse = y.reduce((s, v, x) => s + (v - (icpt + slope * x)) ** 2, 0);
  return { sigma: m <= 2 ? 0 : Math.sqrt(sse / (m - 2)), at: (k: number) => icpt + slope * (m - 1 + k) };
}

/** `series` = monthly revenue, oldest first, ending at the latest complete month (capped to the last 36 here). */
export function forecastRevenue(series: { month: string; cents: number }[], h = 3): Forecast {
  const s = series.slice(-36);
  if (s.length < MIN_MONTHS) return { ok: false, reason: "Forecast needs at least 6 months of data." };
  const y = s.map((p) => p.cents);
  const { sigma, at } = s.length >= 24 ? holtWinters(y) : ols(y.slice(-12));
  const last = s[s.length - 1].month;
  const points = Array.from({ length: h }, (_, i) => {
    const k = i + 1;
    const f = at(k);
    const band = 1.96 * sigma * Math.sqrt(k);
    const cents = Math.max(0, Math.round(f));
    return { month: addMonths(last, k), cents, lowCents: Math.max(0, Math.round(f - band)), highCents: Math.max(cents, Math.round(f + band)) };
  });
  return { ok: true, points };
}

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;

/** Forecast from the ledger: monthly revenue from the first data month to lastMonth (36 months at most). Shared by dashboard and Ask Pulse. */
export function ledgerForecast(l: Ledger, lastMonth: string): Forecast {
  const firstMonth = l.firstDate?.slice(0, 7);
  if (!firstMonth || firstMonth > lastMonth) return forecastRevenue([]);
  const months = monthRanges(lastMonth, Math.min(36, monthIndex(lastMonth) - monthIndex(firstMonth) + 1)).map((m) => m.month);
  const cents = monthlyRevenue(l, months);
  return forecastRevenue(months.map((month, i) => ({ month, cents: cents[i] })));
}
