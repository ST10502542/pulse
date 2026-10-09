// Revenue bridge + the "why did revenue change" answer. ONE quantity: billed revenue in integer cents, split per customer.
// The sentence and the "Show the numbers" table both read the same bridge lines, so they cannot contradict each other (D6.1).
import { compactMoney, fmtChange, fmtNum1, fmtPct, fmtPts, fmtRateChange, formatMoney } from "@/lib/format";
import { reportHref, type ReportParams } from "@/lib/report-params";
import {
  acquisitions,
  avgMonthlyChurn,
  changePct,
  customerRevenue,
  isActiveAt,
  revenue,
  SEGMENTS,
  type Ledger,
  type Range,
  type Segment,
} from "@/server/domain/metrics";
import type { Period, PeriodKey } from "@/server/domain/period";
import { collector } from "./guard";
import { EMPTY_MESSAGE } from "./prompts";
import type { NumbersRow } from "./types";

// ---------- revenue bridge (AC-S4-4) ----------

export type BridgeLine = { key: string; label: string; cents: number };
const LINES: { key: string; label: string }[] = [
  ...SEGMENTS.map((s) => ({ key: `new:${s}`, label: `New customers: ${s}` })),
  { key: "churn", label: "Churned customers" },
  { key: "expansion", label: "Retained: expansion" },
  { key: "contraction", label: "Retained: contraction" },
  { key: "timing", label: "Annual billing timing" },
  { key: "joined", label: "Full period for recent joiners" },
  { key: "reactivation", label: "Reactivations" },
  { key: "other", label: "Other" },
];

/**
 * Splits revenue(cur) - revenue(prev) per customer, exactly (integer cents, sum of lines === totalChange). Customers are classified by
 * lifecycle, not by the sign of their change (D6.3):
 *  - acquired in cur -> new; billed in prev and not active at the end of cur -> churn (the whole change, even if they paid part of cur);
 *  - reactivated in cur -> reactivation; annual customer billed in only one of the two periods -> annual billing timing;
 *  - acquired during prev and billed in both -> "joined last period" (they simply have a longer billing window now);
 *  - everyone else billed in both periods -> expansion / contraction by the sign of the change.
 */
export function revenueBridge(l: Ledger, cur: Range, prev: Range): { totalChange: number; lines: BridgeLine[] } {
  const rc = customerRevenue(l, cur);
  const qc = customerRevenue(l, prev);
  const acq = new Map<string, Segment>();
  const react = new Set<string>();
  const annual = new Set<string>();
  const acqPrev = new Set<string>();
  for (const e of l.events) {
    if (e.type !== "new" && e.type !== "renewal") continue;
    const inCur = e.date >= cur.start && e.date <= cur.end;
    const inPrev = e.date >= prev.start && e.date <= prev.end;
    if (!inCur && !inPrev) continue;
    if (e.billing === "annual") annual.add(e.customerId);
    if (inCur && e.role === "acquisition" && !acq.has(e.customerId)) acq.set(e.customerId, e.segment);
    if (inCur && e.role === "reactivation") react.add(e.customerId);
    if (inPrev && e.role === "acquisition") acqPrev.add(e.customerId);
  }
  const sums = new Map(LINES.map((x) => [x.key, 0]));
  const put = (k: string, v: number) => sums.set(k, sums.get(k)! + v);
  for (const id of new Set([...rc.keys(), ...qc.keys()])) {
    const r = rc.get(id) ?? 0;
    const q = qc.get(id) ?? 0;
    const d = r - q;
    const seg = acq.get(id);
    if (seg && q === 0) put(`new:${seg}`, r);
    else if (q > 0 && !isActiveAt(l, id, cur.end)) put("churn", d);
    else if (react.has(id)) put("reactivation", d);
    else if (annual.has(id) && (q === 0 || r === 0)) put("timing", d);
    else if (q > 0 && r > 0 && acqPrev.has(id)) put("joined", d);
    else if (q > 0 && r > 0 && d > 0) put("expansion", d);
    else if (q > 0 && r > 0 && d < 0) put("contraction", d);
    else put("other", d);
  }
  return { totalChange: revenue(l, cur) - revenue(l, prev), lines: LINES.map((x) => ({ ...x, cents: sums.get(x.key)! })) };
}

/** Revenue from customers acquired in r, by segment (the previous-period counterpart of the bridge's new-customer lines). */
function newRevenue(l: Ledger, r: Range): Record<Segment, number> {
  const rev = customerRevenue(l, r);
  const out: Record<Segment, number> = { SMB: 0, "Mid-Market": 0, Enterprise: 0 };
  const seen = new Set<string>();
  for (const e of l.events) {
    if ((e.type !== "new" && e.type !== "renewal") || e.role !== "acquisition" || e.date < r.start || e.date > r.end || seen.has(e.customerId)) continue;
    seen.add(e.customerId);
    out[e.segment] += rev.get(e.customerId) ?? 0;
  }
  return out;
}

// ---------- shared pieces ----------

export type Checked = { kind: "empty_workspace" | "no_data" | "insufficient_history"; message: string };

/** Steps 1-3 of every period answer: nothing at all, nothing in the period, nothing before it. */
export function precheck(l: Ledger, p: Period): Checked | null {
  if (l.firstDate === null) return { kind: "empty_workspace", message: EMPTY_MESSAGE };
  const hasInPeriod = l.events.some((e) => e.date >= p.cur.start && e.date <= p.cur.end);
  if (!hasInPeriod) return { kind: "no_data", message: `There's no data for ${p.label}.` };
  if (l.firstDate >= p.cur.start) return { kind: "insufficient_history", message: `There isn't enough history to compare ${p.label} with the period before.` };
  return null;
}

export type Explained = { message: string; allowed: string[]; numbers: NumbersRow[]; premiseCorrected?: boolean };

export const signedMoney = (c: number) => (c === 0 ? formatMoney(0) : `${c > 0 ? "+" : "-"}${formatMoney(Math.abs(c))}`);
const lc = (s: Segment) => (s === "SMB" ? s : s.toLowerCase());

/** Hrefs only when the answer's period maps to a drill-down period key. */
export const hrefFor = (period: PeriodKey | null, p: Partial<ReportParams>) => (period ? reportHref({ ...p, period }) : undefined);

const segOf = (key: string) => (key.startsWith("new:") ? (key.slice(4) as Segment) : null);
const nameOf = (key: string): string => {
  const seg = segOf(key);
  if (seg) return `new ${lc(seg)} customer revenue`;
  return (
    { churn: "churn losses", expansion: "upgrades", contraction: "downgrades", timing: "annual billing timing", joined: "customers who joined last period", reactivation: "reactivations", other: "other changes" } as Record<string, string>
  )[key];
};

/** Revenue explanation for any period: the sentence and the "Show the numbers" rows are both built from the same bridge lines. Precondition: precheck() returned null. */
export function explainRevenue(l: Ledger, p: Period, opts: { dir?: "down" | "up" | null; hrefPeriod?: PeriodKey | null } = {}): Explained {
  const { allowed, t } = collector();
  t(p.label);
  t(p.prevLabel);
  const hrefPeriod = opts.hrefPeriod ?? null;
  const cur = revenue(l, p.cur);
  const prev = revenue(l, p.prev);
  const pct = changePct(cur, prev);
  const bridge = revenueBridge(l, p.cur, p.prev);
  const total = bridge.totalChange;
  const lines = bridge.lines.filter((x) => x.cents !== 0);
  const ca = acquisitions(l, p.cur).bySegment;
  const pa = acquisitions(l, p.prev).bySegment;
  const [pr, cr] = [avgMonthlyChurn(l, p.prev), avgMonthlyChurn(l, p.cur)];
  const churnName = p.months.length > 1 ? "Average monthly churn" : "Churn";

  // Numbers: one row per non-zero bridge line (largest first); Effect is that line's dollars; the rows sum to the total.
  const prevNew = newRevenue(l, p.prev);
  const context = (key: string): string | undefined => {
    const seg = segOf(key);
    if (seg) return `${seg} acquisitions ${pa[seg]} → ${ca[seg]}${changePct(ca[seg], pa[seg]) === null ? "" : `, ${fmtChange(changePct(ca[seg], pa[seg]))}`}; new revenue last period ${formatMoney(prevNew[seg])}`;
    if (key === "churn") return pr === null || cr === null ? undefined : `${churnName} ${fmtPct(pr)} → ${fmtPct(cr)}`;
    return (
      { expansion: "Retained customers paying more", contraction: "Retained customers paying less", timing: "Annual plans billed in only one of the two periods", joined: `Customers who joined in ${p.prevLabel}`, reactivation: "Customers who came back" } as Record<string, string>
    )[key];
  };
  const hrefOf = (key: string) => {
    const seg = segOf(key);
    if (seg) return hrefFor(hrefPeriod, { metric: "acquisition", dim: "product", segment: seg });
    return key === "churn" ? hrefFor(hrefPeriod, { metric: "churn", dim: "segment" }) : undefined;
  };
  const numbers: NumbersRow[] = [...lines]
    .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))
    .map((x) => ({ label: x.label, effect: signedMoney(x.cents), context: context(x.key), href: hrefOf(x.key) }));
  numbers.push({ label: "Total change", effect: signedMoney(total), context: `Revenue ${formatMoney(prev)} → ${formatMoney(cur)} (${fmtChange(pct)})`, total: true });

  const done = (message: string, premiseCorrected = false): Explained => ({ message, allowed, numbers, premiseCorrected });
  if (pct === null) return done(`Revenue was ${t(compactMoney(cur))} in ${p.label}, with no revenue in ${p.prevLabel} to compare.`);

  const phrase = (x: BridgeLine) => `${nameOf(x.key)} (${t(compactMoney(Math.abs(x.cents)))})`;
  if (fmtChange(pct) === "0%") {
    const by = (sgn: number) => lines.filter((x) => Math.sign(x.cents) === sgn).sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))[0];
    const parts = [by(1), by(-1)].filter((x): x is BridgeLine => !!x).map(phrase);
    return done(`Revenue was flat (${t("0%")} change).${parts.length ? ` Offsetting drivers: ${parts.join(" and ")}.` : ""}`);
  }

  const decreased = pct < 0;
  const word = decreased ? "decreased" : "increased";
  const x = t(fmtNum1(Math.abs(pct)));
  const corrected = (opts.dir === "down" && !decreased) || (opts.dir === "up" && decreased);
  const head = `${corrected ? "Revenue actually" : "Revenue"} ${word} ${x}%`;
  // Lead with the largest lines moving the same way as the total, each >= 10% of the total change, at most 2.
  // Same-sign lines sum to at least |total| and there are at most 10 lines, so the largest is >= 10%; the fallback guards ties/rounding.
  const sameSign = lines.filter((b) => Math.sign(b.cents) === Math.sign(total)).sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  const big = sameSign.filter((b) => Math.abs(b.cents) >= 0.1 * Math.abs(total));
  const leads = (big.length ? big : sameSign.slice(0, 1)).slice(0, 2);

  if (!decreased) return done(`${head}, primarily because of ${leads.map(phrase).join(" and ")}.`, corrected);

  // Supporting rates/counts are cited only when they point the same way as the line they support.
  const parts: string[] = [];
  if (leads.some((b) => b.key === "churn") && pr !== null && cr !== null && cr > pr && fmtPct(pr) !== fmtPct(cr)) {
    parts.push(`${churnName.toLowerCase()} increased from ${t(fmtPct(pr))} to ${t(fmtPct(cr))}`);
  }
  const newCur = lines.filter((b) => segOf(b.key)).reduce((n, b) => n + b.cents, 0);
  const leadSum = leads.reduce((n, b) => n + Math.abs(b.cents), 0);
  if (newCur <= 0 || leadSum <= newCur) return done(`${head}, primarily because of ${leads.map(phrase).join(" and ")}${parts.length ? ` (${parts.join(" while ")})` : ""}.`, corrected);

  // The losses outweighed new-customer revenue; name the segment whose new revenue fell most, if its acquisition count fell too.
  const fell = SEGMENTS.map((s) => ({ s, drop: prevNew[s] - (lines.find((b) => b.key === `new:${s}`)?.cents ?? 0) })).sort((a, b) => b.drop - a.drop)[0];
  const acqChg = changePct(ca[fell.s], pa[fell.s]);
  if (fell.drop > 0 && acqChg !== null && acqChg < 0 && fmtNum1(acqChg) !== "0") parts.push(`${lc(fell.s)} customer acquisition fell ${t(fmtNum1(Math.abs(acqChg)))}%`);
  return done(`${head} as ${leads.map((b) => nameOf(b.key)).join(" and ")} outweighed new-customer revenue${parts.length ? `: ${parts.join(" while ")}` : ""}.`, corrected);
}

/** Churn explanation: rate change, customer counts, and the segment that moved most in that direction. */
export function explainChurn(l: Ledger, p: Period, hrefPeriod: PeriodKey | null = null): Explained {
  const { allowed, t } = collector();
  t(p.label);
  t(p.prevLabel);
  const [pr, cr] = [avgMonthlyChurn(l, p.prev), avgMonthlyChurn(l, p.cur)];
  const count = (r: Range) => {
    const by: Record<Segment, number> = { SMB: 0, "Mid-Market": 0, Enterprise: 0 };
    for (const e of l.events) if (e.role === "churn" && e.date >= r.start && e.date <= r.end) by[e.segment]++;
    return by;
  };
  const [pc, cc] = [count(p.prev), count(p.cur)];
  const sum = (b: Record<Segment, number>) => b.SMB + b["Mid-Market"] + b.Enterprise;
  const pts = pr === null || cr === null ? null : cr - pr;
  const dirWord = pts === null ? null : fmtPts(pts) === "0 pts" ? "was unchanged" : pts > 0 ? "increased" : "decreased";
  const rate = (r: number | null) => (r === null ? t("n/a") : t(fmtPct(r)));
  const name = p.months.length > 1 ? "Average monthly churn" : "Churn";
  let message = `${name} ${dirWord ?? "could not be compared"} from ${rate(pr)} to ${rate(cr)} (${t(fmtPts(pts))}): ${t(String(sum(cc)))} customers churned in ${p.label} vs ${t(String(sum(pc)))} in ${p.prevLabel}.`;
  if (pts !== null && dirWord !== "was unchanged") {
    const best = SEGMENTS.map((s) => ({ s, d: (cc[s] - pc[s]) * Math.sign(pts) })).sort((a, b) => b.d - a.d)[0];
    if (best.d > 0) message += ` The biggest change was in ${best.s} (${t(String(pc[best.s]))} -> ${t(String(cc[best.s]))} churned).`;
  }
  const numbers: NumbersRow[] = [
    { label: p.months.length > 1 ? "Churn (avg / mo)" : "Churn", previous: pr === null ? "n/a" : fmtPct(pr), current: cr === null ? "n/a" : fmtPct(cr), change: fmtRateChange(pr, cr), href: hrefFor(hrefPeriod, { metric: "churn", dim: "segment" }) },
    { label: "Customers churned", previous: String(sum(pc)), current: String(sum(cc)), change: fmtChange(changePct(sum(cc), sum(pc))), href: hrefFor(hrefPeriod, { metric: "churn", dim: "segment" }) },
    ...SEGMENTS.map((s) => ({ label: `${s} churned`, previous: String(pc[s]), current: String(cc[s]), change: fmtChange(changePct(cc[s], pc[s])), href: hrefFor(hrefPeriod, { metric: "churn", dim: "product", segment: s }) })),
  ];
  return { message, allowed, numbers };
}
