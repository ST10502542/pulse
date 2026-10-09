// Pure answer builders: (intent, period, ledger, today) -> AskAnswer. No DB, no clock, no I/O.
// Every deterministic message is checked against the display strings its builder formatted (guard.ts).
import { compactMoney, figureMoney, fmtChange, fmtPct, fmtPts, fmtRateChange, formatMoney } from "@/lib/format";
import type { ReportParams } from "@/lib/report-params";
import { addMonths, latestCompleteMonth } from "@/server/domain/dates";
import { ledgerForecast } from "@/server/domain/forecast";
import {
  acquisitions,
  activeAt,
  avgMonthlyChurn,
  changePct,
  conversion,
  countryPerformance,
  mrrAt,
  pointsChange,
  revenue,
  revenueByKey,
  topProducts,
  type Ledger,
} from "@/server/domain/metrics";
import { monthPeriod, resolvePeriod, type Period, type PeriodKey } from "@/server/domain/period";
import { explainChurn, explainRevenue, hrefFor, precheck } from "./drivers";
import { collector, isConsistent } from "./guard";
import { EMPTY_MESSAGE, HELP_MESSAGE, SUGGESTED_PROMPTS } from "./prompts";
import type { AskAnswer, Intent, NumbersRow, PeriodSel } from "./types";

const LABEL = "Pulse analysis" as const;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (m: string) => `${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const int = (n: number) => n.toLocaleString("en-US");
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryLabel = (code: string) => {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code; // not a valid region code
  }
};

type Built = { message: string; allowed: string[]; numbers?: NumbersRow[]; premiseCorrected?: boolean };

export const helpAnswer = (): AskAnswer => ({ kind: "help", label: LABEL, message: HELP_MESSAGE, suggestions: [...SUGGESTED_PROMPTS] });

/** Resolves the period phrase. A named month is the most recent one with that name (or the given year); later than the last complete month -> null. */
function resolve(sel: PeriodSel, today: string): { period: Period; hrefPeriod: PeriodKey | null } | { missing: Period } {
  const last = latestCompleteMonth(today);
  if (sel.kind === "key") return { period: resolvePeriod(sel.key, today), hrefPeriod: sel.key };
  const mm = String(sel.month).padStart(2, "0");
  let month = `${sel.year ?? last.slice(0, 4)}-${mm}`;
  if (sel.year === undefined && month > last) month = addMonths(month, -12);
  const period = monthPeriod(month);
  if (month > last) return { missing: period };
  return { period, hrefPeriod: month === last ? "1m" : null };
}

const deltaText = (change: number | null, prevLabel: string) => {
  if (change === null) return `(${prevLabel} has no data to compare)`;
  if (fmtChange(change) === "0%") return `unchanged from ${prevLabel}`;
  return `${change > 0 ? "up" : "down"} ${fmtChange(Math.abs(change)).slice(1)} from ${prevLabel}`;
};

function kpiAnswer(l: Ledger, p: Period, metric: Extract<Intent, { kind: "kpi" }>["metric"], hrefPeriod: PeriodKey | null): Built {
  const { allowed, t } = collector();
  t(p.label);
  t(p.prevLabel);
  const multi = p.months.length > 1;
  const href = (m: ReportParams["metric"]) => hrefFor(hrefPeriod, { metric: m, dim: "segment" });
  type Spec = { name: string; at?: boolean; cur: number | null; prev: number | null; show: (v: number) => string; plain: (v: number) => string; rate?: boolean; drill: ReportParams["metric"] };
  const specs: Record<typeof metric, Spec> = {
    revenue: { name: "Revenue", cur: revenue(l, p.cur), prev: revenue(l, p.prev), show: (v) => figureMoney(v), plain: formatMoney, drill: "revenue" },
    mrr: { name: "MRR", at: true, cur: mrrAt(l, p.cur.end), prev: mrrAt(l, p.prev.end), show: (v) => figureMoney(v), plain: formatMoney, drill: "mrr" },
    customers: { name: "Customers", at: true, cur: activeAt(l, p.cur.end), prev: activeAt(l, p.prev.end), show: int, plain: int, drill: "customers" },
    acquisition: { name: "New customers", cur: acquisitions(l, p.cur).total, prev: acquisitions(l, p.prev).total, show: int, plain: int, drill: "acquisition" },
    churn: { name: `${multi ? "Average monthly churn" : "Churn"} rate`, cur: avgMonthlyChurn(l, p.cur), prev: avgMonthlyChurn(l, p.prev), show: fmtPct, plain: fmtPct, rate: true, drill: "churn" },
    conversion: { name: "Conversion rate", cur: conversion(l, p.cur).rate, prev: conversion(l, p.prev).rate, show: fmtPct, plain: fmtPct, rate: true, drill: "acquisition" },
  };
  const s = specs[metric];
  const change = s.rate ? pointsChange(s.cur, s.prev) : changePct(s.cur, s.prev);
  const row: NumbersRow = {
    label: s.name,
    previous: s.prev === null ? "n/a" : s.plain(s.prev),
    current: s.cur === null ? "n/a" : s.plain(s.cur),
    change: s.rate ? fmtRateChange(s.prev, s.cur) : fmtChange(change),
    href: href(s.drill),
  };
  const head = s.at ? `${s.name} at the end of ${p.label}` : `${s.name} for ${p.label}`;
  if (s.cur === null) return { message: `${head} is n/a (nothing to measure it against).`, allowed, numbers: [row] };
  const value = t(s.show(s.cur));
  let tail: string;
  if (s.rate) {
    if (s.prev === null) tail = `(${p.prevLabel} has no data to compare)`;
    else if (fmtPts(change) === "0 pts") tail = `unchanged from ${t(fmtPct(s.prev))} (${t("0")} pts)`;
    else tail = `${change! > 0 ? "up" : "down"} from ${t(fmtPct(s.prev))} (${t(fmtPts(change))})`;
  } else if (change !== null && fmtChange(change) !== "0%") {
    tail = `${change > 0 ? "up" : "down"} ${t(fmtChange(Math.abs(change)).slice(1))} from ${p.prevLabel}`;
  } else tail = deltaText(change, p.prevLabel);
  const verb = metric === "acquisition" ? "totalled" : "was";
  const sep = tail.startsWith("(") ? " " : ", ";
  return { message: `${head} ${verb} ${value}${sep}${tail}.`, allowed, numbers: [row] };
}

function productsAnswer(l: Ledger, p: Period, hrefPeriod: PeriodKey | null): Built {
  const { allowed, t } = collector();
  t(p.label);
  t(p.prevLabel);
  const rows = topProducts(l, p.cur, p.prev, 5);
  if (!rows.length) return { message: `There was no product revenue in ${p.label}.`, allowed };
  const before = revenueByKey(l, p.prev, "product");
  const named = new Set(rows.filter((r) => !r.isOther).map((r) => r.name));
  const prevOf = (r: (typeof rows)[number]) => (r.isOther ? [...before].filter(([k]) => !named.has(k)).reduce((s, [, v]) => s + v, 0) : (before.get(r.name) ?? 0));
  const top = rows.filter((r) => !r.isOther).slice(0, 3);
  const list = top.map((r) => `${t(r.name)} ${t(compactMoney(r.revenueCents))} (${t(fmtPct(r.sharePct))})`).join(", ");
  return {
    message: `Top products for ${p.label}: ${list}.`,
    allowed,
    numbers: rows.map((r) => ({
      label: r.name,
      previous: formatMoney(prevOf(r)),
      current: formatMoney(r.revenueCents),
      change: fmtChange(r.changePct),
      contribution: `${fmtPct(r.sharePct)} of revenue`,
      href: r.isOther ? undefined : hrefFor(hrefPeriod, { metric: "revenue", dim: "country", product: r.name }),
    })),
  };
}

function countriesAnswer(l: Ledger, p: Period, hrefPeriod: PeriodKey | null): Built {
  const { allowed, t } = collector();
  t(p.label);
  t(p.prevLabel);
  const rows = countryPerformance(l, p.cur, p.prev);
  if (!rows.length) return { message: `There was no country revenue in ${p.label}.`, allowed };
  const [best, worst] = [rows[0], rows.length > 1 ? rows[rows.length - 1] : null];
  const sentence = (r: (typeof rows)[number]) => `${t(countryLabel(r.code))} with ${t(compactMoney(r.revenueCents))}`;
  let message = `Best country for ${p.label}: ${sentence(best)} (${t(fmtPct(best.sharePct))} of revenue, ${t(fmtChange(best.changePct))}).`;
  if (worst) message += ` Weakest: ${sentence(worst)} (${t(fmtChange(worst.changePct))}).`;
  const before = revenueByKey(l, p.prev, "country");
  return {
    message,
    allowed,
    numbers: rows.slice(0, 10).map((r) => ({
      label: countryLabel(r.code),
      previous: formatMoney(before.get(r.code) ?? 0),
      current: formatMoney(r.revenueCents),
      change: fmtChange(r.changePct),
      contribution: `${fmtPct(r.sharePct)} of revenue`,
      href: hrefFor(hrefPeriod, { metric: "revenue", dim: "product", country: r.code }),
    })),
  };
}

/** Executes a parsed question against the ledger. `today` is the workspace-local date. */
export function execute(parsed: { intent: Intent; period: PeriodSel }, l: Ledger, today: string): AskAnswer {
  const { intent } = parsed;
  if (intent.kind === "help") return helpAnswer();
  if (l.firstDate === null) return { kind: "empty_workspace", label: LABEL, message: EMPTY_MESSAGE };

  if (intent.kind === "forecast") {
    const f = ledgerForecast(l, latestCompleteMonth(today));
    if (!f.ok) return { kind: "no_forecast", label: LABEL, message: f.reason };
    const { allowed, t } = collector();
    const parts = f.points.map((pt) => `${t(monthName(pt.month))} ${t(compactMoney(pt.cents))} (range ${t(compactMoney(pt.lowCents))} to ${t(compactMoney(pt.highCents))})`);
    return finish(intent, { message: `Revenue forecast: ${parts.join(", ")}.`, allowed, numbers: f.points.map((pt) => ({ label: monthName(pt.month), previous: "-", current: formatMoney(pt.cents), change: `range ${formatMoney(pt.lowCents)} to ${formatMoney(pt.highCents)}` })) });
  }

  const r = resolve(parsed.period, today);
  if ("missing" in r) return { kind: "no_data", label: LABEL, message: `There's no data for ${r.missing.label}.`, period: { label: r.missing.label, prevLabel: r.missing.prevLabel } };
  const { period: p, hrefPeriod } = r;
  const bad = precheck(l, p);
  if (bad) return { kind: bad.kind, label: LABEL, message: bad.message, period: { label: p.label, prevLabel: p.prevLabel } };

  let built: Built;
  switch (intent.kind) {
    case "why_revenue":
      built = explainRevenue(l, p, { dir: intent.dir, hrefPeriod });
      break;
    case "why_churn":
      built = explainChurn(l, p, hrefPeriod);
      break;
    case "kpi":
      built = kpiAnswer(l, p, intent.metric, hrefPeriod);
      break;
    case "top_products":
      built = productsAnswer(l, p, hrefPeriod);
      break;
    case "countries":
      built = countriesAnswer(l, p, hrefPeriod);
      break;
  }
  return finish(intent, built, { label: p.label, prevLabel: p.prevLabel });
}

function finish(intent: Intent, b: Built, period?: AskAnswer["period"]): AskAnswer {
  if (!isConsistent(b.message, b.allowed)) {
    console.error("[insights] guard failed", intent.kind); // never the question text
    return helpAnswer();
  }
  return { kind: "answer", label: LABEL, message: b.message, premiseCorrected: b.premiseCorrected ?? false, ...(period && { period }), ...(b.numbers && { numbers: b.numbers }) };
}

