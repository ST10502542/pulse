// Weekly report snapshot (report.payload): the type, and the pure builder. Every figure comes from metrics.ts or the Ask Pulse engine,
// so the report can never disagree with the dashboard, Ask or drill-down for the same ranges (AC-S10-4).
import { countryName } from "@/lib/countries";
import { latestCompleteMonth } from "./dates";
import { ledgerForecast } from "./forecast";
import { acquisitions, activeAt, changePct, churn, conversion, countryPerformance, mrrAt, revenue, topProducts, type Ledger } from "./metrics";
import { weekPeriod } from "./period";

export type Cmp = { current: number; previous: number; change: number | null };
type Share = { revenueCents: number; sharePct: number; changePct: number | null };

export type ReportPayload = {
  week: { start: string; end: string; label: string };
  prevWeek: { start: string; end: string; label: string };
  timezone: string;
  noActivity: boolean;
  /** True when the week is earlier than the calendar-latest complete week because the data ends sooner (D7). */
  weekChosenByDataEnd: boolean;
  kpis: {
    revenue: Cmp;
    newCustomers: Cmp;
    churned: Cmp;
    trials: Cmp;
    mrrEndCents: number;
    customersEnd: number;
  };
  topProducts: (Share & { name: string; isOther: boolean })[];
  topCountries: (Share & { code: string; name: string })[];
  monthInReview: { label: string; message: string } | null;
  forecast:
    | { ok: true; points: { month: string; cents: number; lowCents: number; highCents: number }[] }
    | { ok: false; reason: string };
};


/**
 * `today` is the workspace-local date. `weekRef` is the date whose latest complete Monday-Sunday week is reported (D7: the service passes the day after
 * min(yesterday, last event date)). `monthInReview` is the Ask engine's answer, computed by the service so the domain stays free of insights imports.
 */
export function buildReportPayload(l: Ledger, today: string, timezone: string, weekRef: string, monthInReview: ReportPayload["monthInReview"]): ReportPayload {
  const w = weekPeriod(weekRef);
  const { cur, prev } = w;
  const forecast = ledgerForecast(l, latestCompleteMonth(today));
  // A previous week starting before the first event is only partly covered (8-13 days of data): its change % would mislead, so n/a.
  // A drop to 0 stays exact (-100% whatever the uncovered days held).
  const prevCovered = l.firstDate !== null && l.firstDate <= prev.start;
  const known = (current: number) => prevCovered || current === 0;
  const cmp = (current: number, previous: number): Cmp => ({ current, previous, change: known(current) ? changePct(current, previous) : null });

  return {
    week: { start: cur.start, end: cur.end, label: w.label },
    prevWeek: { start: prev.start, end: prev.end, label: w.prevLabel },
    timezone,
    weekChosenByDataEnd: cur.start !== weekPeriod(today).cur.start,
    noActivity: !l.events.some((e) => e.date >= cur.start && e.date <= cur.end),
    kpis: {
      revenue: cmp(revenue(l, cur), revenue(l, prev)),
      newCustomers: cmp(acquisitions(l, cur).total, acquisitions(l, prev).total),
      churned: cmp(churn(l, cur).churned, churn(l, prev).churned),
      trials: cmp(conversion(l, cur).trials, conversion(l, prev).trials),
      mrrEndCents: mrrAt(l, cur.end),
      customersEnd: activeAt(l, cur.end),
    },
    topProducts: topProducts(l, cur, prev, 5).map((p) => ({ name: p.name, isOther: p.isOther, revenueCents: p.revenueCents, sharePct: p.sharePct, changePct: known(p.revenueCents) ? p.changePct : null })),
    topCountries: countryPerformance(l, cur, prev)
      .slice(0, 5)
      .map((c) => ({ code: c.code, name: countryName(c.code), revenueCents: c.revenueCents, sharePct: c.sharePct, changePct: known(c.revenueCents) ? c.changePct : null })),
    monthInReview,
    forecast,
  };
}
