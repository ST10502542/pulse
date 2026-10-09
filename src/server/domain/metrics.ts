// The ONLY home of metric definitions. Dashboard, drill-down, Ask Pulse and weekly reports call these; never re-derive.
// Pure: no DB, no Date.now. Money is integer cents; dates are workspace-local YYYY-MM-DD strings.
import { addDays, addMonths, monthEnd, monthStart } from "./dates";

export const SEGMENTS = ["SMB", "Mid-Market", "Enterprise"] as const;
export const EVENT_TYPES = ["trial", "new", "renewal", "churn"] as const;
export const BILLINGS = ["monthly", "annual"] as const;
export type Billing = (typeof BILLINGS)[number];
export type Segment = (typeof SEGMENTS)[number];
export type EventType = (typeof EVENT_TYPES)[number];

export type Ev = {
  date: string;
  customerId: string;
  segment: Segment;
  product: string;
  country: string;
  type: EventType;
  amountCents: number; // always the amount actually billed
  billing?: Billing; // absent = monthly
};
export type Range = { start: string; end: string }; // inclusive local dates
export type Attrs = { segment: Segment; product: string; country: string };
export type Role = "acquisition" | "churn" | "renewal" | "reactivation" | "ignored" | "trial";
export type LEv = Ev & { prevMrrCents: number; wasActive: boolean; role: Role };
/** `expires`: first date an annual billing no longer covers (billing date + 12 months); null for monthly / churned. */
export type State = { date: string; active: boolean; mrrCents: number; attrs: Attrs; expires: string | null };
export type Ledger = {
  events: LEv[];
  customers: Map<string, { states: State[] }>;
  firstDate: string | null;
  lastDate: string | null;
};

/** "12.50" -> 1250. Callers validate the format first. */
export function dollarsToCents(value: string): number {
  const [whole, frac = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/**
 * Billing: `amount` is what was billed. Monthly: MRR = amount. Annual: MRR = round(amount / 12), and the customer stays
 * active for 12 months after each billing (no churn or "other" in between).
 */
export const monthlyCents = (e: Pick<Ev, "billing" | "amountCents">) => (e.billing === "annual" ? Math.round(e.amountCents / 12) : e.amountCents);

/** Same day-of-month 12 months later, clamped (Feb 29 -> Feb 28). */
const coverageEnd = (date: string) => {
  const m = addMonths(date.slice(0, 7), 12);
  const d = `${m}-${date.slice(8)}`;
  return d > monthEnd(m) ? monthEnd(m) : d;
};
const isLive = (s: State | undefined, d: string): s is State => !!s?.active && (s.expires === null || d < s.expires);

const TYPE_ORDER: Record<EventType, number> = { trial: 0, new: 1, renewal: 2, churn: 3 };
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function buildLedger(input: Ev[]): Ledger {
  const sorted = [...input].sort(
    (a, b) =>
      cmp(a.date, b.date) || cmp(a.customerId, b.customerId) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.amountCents - b.amountCents,
  );
  const customers: Ledger["customers"] = new Map();
  const cur = new Map<string, { active: boolean; mrr: number; expires: string | null; attrs: Attrs }>();
  const events: LEv[] = [];
  for (const e of sorted) {
    let c = customers.get(e.customerId);
    if (!c) customers.set(e.customerId, (c = { states: [] }));
    let s = cur.get(e.customerId);
    if (!s) cur.set(e.customerId, (s = { active: false, mrr: 0, expires: null, attrs: { segment: e.segment, product: e.product, country: e.country } }));
    const wasActive = s.active && (s.expires === null || e.date <= s.expires); // billing on the expiry day is a renewal
    const prevMrrCents = wasActive ? s.mrr : 0;
    let role: Role;
    let changed = true;
    if (e.type === "trial") {
      role = "trial";
      changed = false;
    } else if (e.type === "new") {
      role = wasActive ? "renewal" : "acquisition";
    } else if (e.type === "renewal") {
      role = wasActive ? "renewal" : "reactivation";
    } else if (wasActive) {
      role = "churn";
    } else {
      role = "ignored";
      changed = false;
    }
    if (changed) {
      if (e.type === "churn") {
        s.active = false;
        s.mrr = 0; // churn keeps the previous attrs
        s.expires = null;
      } else {
        s.active = true;
        s.mrr = monthlyCents(e);
        s.expires = e.billing === "annual" ? coverageEnd(e.date) : null;
        s.attrs = { segment: e.segment, product: e.product, country: e.country };
      }
      c.states.push({ date: e.date, active: s.active, mrrCents: s.mrr, attrs: s.attrs, expires: s.expires });
    }
    events.push({ ...e, prevMrrCents, wasActive, role });
  }
  return { events, customers, firstDate: sorted[0]?.date ?? null, lastDate: sorted.at(-1)?.date ?? null };
}

/** Last state with date <= d (binary search); undefined before the first entry. */
export function stateAt(states: State[], d: string): State | undefined {
  let lo = 0;
  let hi = states.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (states[mid].date <= d) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans < 0 ? undefined : states[ans];
}

const inRange = (d: string, r: Range) => d >= r.start && d <= r.end;

export function revenue(l: Ledger, r: Range): number {
  let sum = 0;
  for (const e of l.events) if ((e.type === "new" || e.type === "renewal") && inRange(e.date, r)) sum += e.amountCents;
  return sum;
}

// One pass over customers yields both MRR and active count; memoised per ledger + date (a dashboard asks for ~25 distinct dates, ~70 times).
const snapCache = new WeakMap<Ledger, Map<string, { mrr: number; active: number }>>();
function snapshot(l: Ledger, d: string): { mrr: number; active: number } {
  let m = snapCache.get(l);
  if (!m) snapCache.set(l, (m = new Map()));
  let r = m.get(d);
  if (!r) {
    if (m.size >= 512) m.clear(); // bound memory: a long-lived cached ledger gains ~25 new dates per server day
    let mrr = 0;
    let active = 0;
    for (const c of l.customers.values()) {
      const s = stateAt(c.states, d);
      if (isLive(s, d)) {
        mrr += s.mrrCents;
        active++;
      }
    }
    m.set(d, (r = { mrr, active }));
  }
  return r;
}

export const mrrAt = (l: Ledger, d: string): number => snapshot(l, d).mrr;

export const activeAt = (l: Ledger, d: string): number => snapshot(l, d).active;

export function churn(l: Ledger, r: Range): { churned: number; base: number; rate: number | null } {
  let churned = 0;
  for (const e of l.events) if (e.role === "churn" && inRange(e.date, r)) churned++;
  const base = activeAt(l, addDays(r.start, -1));
  return { churned, base, rate: base === 0 ? null : (churned / base) * 100 };
}

/**
 * Churn headline for a whole-month range: the mean of the monthly churn rates (months with no base are skipped).
 * For a single month this equals churn(). Multi-month periods are labelled "Churn (avg / mo)" in the UI.
 */
export function avgMonthlyChurn(l: Ledger, r: Range): number | null {
  const rates: number[] = [];
  const last = r.end.slice(0, 7);
  for (let m = r.start.slice(0, 7); m <= last; m = addMonths(m, 1)) {
    const rate = churn(l, { start: monthStart(m), end: monthEnd(m) }).rate;
    if (rate !== null) rates.push(rate);
  }
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
}

export function conversion(l: Ledger, r: Range): { news: number; trials: number; rate: number | null } {
  let news = 0;
  let trials = 0;
  for (const e of l.events) {
    if (!inRange(e.date, r)) continue;
    if (e.type === "new") news++;
    else if (e.type === "trial") trials++;
  }
  return { news, trials, rate: trials === 0 ? null : (news / trials) * 100 };
}

export function acquisitions(l: Ledger, r: Range): { total: number; bySegment: Record<Segment, number> } {
  const bySegment: Record<Segment, number> = { SMB: 0, "Mid-Market": 0, Enterprise: 0 };
  let total = 0;
  for (const e of l.events)
    if (e.type === "new" && inRange(e.date, r)) {
      total++;
      bySegment[e.segment]++;
    }
  return { total, bySegment };
}

export const changePct = (cur: number | null, prev: number | null): number | null =>
  cur === null || prev === null || prev === 0 ? null : ((cur - prev) / prev) * 100;

export const pointsChange = (cur: number | null, prev: number | null): number | null =>
  cur === null || prev === null ? null : cur - prev;

/** Revenue per month for the given YYYY-MM keys, in one pass over the events. */
export function monthlyRevenue(l: Ledger, months: string[]): number[] {
  const idx = new Map(months.map((m, i) => [m, i]));
  const out = months.map(() => 0);
  for (const e of l.events) {
    if (e.type !== "new" && e.type !== "renewal") continue;
    const i = idx.get(e.date.slice(0, 7));
    if (i !== undefined) out[i] += e.amountCents;
  }
  return out;
}

/** Revenue in r grouped by a row attribute (the row's own segment/product/country). */
export function revenueByKey(l: Ledger, r: Range, key: "segment" | "product" | "country"): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of l.events) if ((e.type === "new" || e.type === "renewal") && inRange(e.date, r)) out.set(e[key], (out.get(e[key]) ?? 0) + e.amountCents);
  return out;
}

export type ProductRow = { name: string; revenueCents: number; sharePct: number; changePct: number | null; isOther: boolean };

/** Products with revenue > 0 in r, revenue desc then name asc; top n plus an "Other" row for the rest. */
export function topProducts(l: Ledger, r: Range, prev: Range, n = 5): ProductRow[] {
  const cur = revenueByKey(l, r, "product");
  const before = revenueByKey(l, prev, "product");
  const all = [...cur].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
  const total = all.reduce((s, [, v]) => s + v, 0);
  const row = (name: string, revenueCents: number, prevCents: number, isOther = false): ProductRow => ({
    name,
    isOther,
    revenueCents,
    sharePct: (revenueCents / total) * 100,
    changePct: changePct(revenueCents, prevCents),
  });
  const rows = all.slice(0, n).map(([name, v]) => row(name, v, before.get(name) ?? 0));
  const rest = all.slice(n);
  if (rest.length) {
    rows.push(row("Other", rest.reduce((s, [, v]) => s + v, 0), rest.reduce((s, [k]) => s + (before.get(k) ?? 0), 0), true));
  }
  return rows;
}

/** n consecutive months ending at lastMonth, oldest first. */
export function monthRanges(lastMonth: string, n: number): { month: string; start: string; end: string }[] {
  return Array.from({ length: n }, (_, i) => {
    const month = addMonths(lastMonth, i - (n - 1));
    return { month, start: monthStart(month), end: monthEnd(month) };
  });
}

/** Is this customer active (covered) at the end of d? */
export function isActiveAt(l: Ledger, customerId: string, d: string): boolean {
  const c = l.customers.get(customerId);
  return !!c && isLive(stateAt(c.states, d), d);
}

/** Revenue per customer in r (new + renewal rows). */
export function customerRevenue(l: Ledger, r: Range): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of l.events) if ((e.type === "new" || e.type === "renewal") && inRange(e.date, r)) out.set(e.customerId, (out.get(e.customerId) ?? 0) + e.amountCents);
  return out;
}

type Mv = { count: number; mrr: number };
export type MrrMovements = { newBySegment: Record<Segment, Mv>; churn: Mv; expansion: Mv; contraction: Mv; reactivation: Mv };

/**
 * Event-based MRR movements in r, in monthly-equivalent cents (annual billings count amount/12, so an annual renewal at the same
 * price is not expansion). Churn counts the MRR the customer had; expansion/contraction come from renewal MRR deltas.
 */
export function mrrMovements(l: Ledger, r: Range): MrrMovements {
  const mv = (): Mv => ({ count: 0, mrr: 0 });
  const out: MrrMovements = { newBySegment: { SMB: mv(), "Mid-Market": mv(), Enterprise: mv() }, churn: mv(), expansion: mv(), contraction: mv(), reactivation: mv() };
  const add = (m: Mv, cents: number) => {
    m.count++;
    m.mrr += cents;
  };
  for (const e of l.events) {
    if (!inRange(e.date, r)) continue;
    if (e.role === "acquisition") add(out.newBySegment[e.segment], monthlyCents(e));
    else if (e.role === "churn") add(out.churn, e.prevMrrCents);
    else if (e.role === "reactivation") add(out.reactivation, monthlyCents(e));
    else if (e.role === "renewal") {
      const delta = monthlyCents(e) - e.prevMrrCents;
      if (delta > 0) add(out.expansion, delta);
      else if (delta < 0) add(out.contraction, -delta);
    }
  }
  return out;
}

export type CountryRow = { code: string; revenueCents: number; sharePct: number; changePct: number | null };

/** Countries with revenue > 0 in r, revenue desc then code asc. */
export function countryPerformance(l: Ledger, r: Range, prev: Range): CountryRow[] {
  const cur = revenueByKey(l, r, "country");
  const before = revenueByKey(l, prev, "country");
  const all = [...cur].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
  const total = all.reduce((s, [, v]) => s + v, 0);
  return all.map(([code, v]) => ({ code, revenueCents: v, sharePct: (v / total) * 100, changePct: changePct(v, before.get(code) ?? 0) }));
}

// ---------- drill-down (SLICE-4): the same definitions as the KPIs, split per row ----------

export const DRILL_METRICS = ["revenue", "mrr", "customers", "churn", "acquisition"] as const;
export type DrillMetric = (typeof DRILL_METRICS)[number];
export type Filters = { segment?: string; product?: string; country?: string };
export type Contribution = { customerId: string; attrs: Attrs; value: number };

const matches = (a: Attrs, f: Filters) =>
  (!f.segment || a.segment === f.segment) && (!f.product || a.product === f.product) && (!f.country || a.country === f.country);
const attrsOf = (e: Ev): Attrs => ({ segment: e.segment, product: e.product, country: e.country });

/**
 * What each row of a metric contributes in range r (filters AND-ed). Sum of values === the KPI value for the same range:
 * revenue = billed cents of new/renewal rows; acquisition = `new` rows (as acquisitions()); churn = churn-role events;
 * mrr / customers = live customers at r.end with their state's attrs (mrrAt / activeAt).
 */
export function contributions(l: Ledger, metric: DrillMetric, r: Range, f: Filters = {}): Contribution[] {
  const out: Contribution[] = [];
  if (metric === "mrr" || metric === "customers") {
    for (const [customerId, c] of l.customers) {
      const s = stateAt(c.states, r.end);
      if (isLive(s, r.end) && matches(s.attrs, f)) out.push({ customerId, attrs: s.attrs, value: metric === "mrr" ? s.mrrCents : 1 });
    }
    return out;
  }
  for (const e of l.events) {
    if (!inRange(e.date, r)) continue;
    const hit = metric === "revenue" ? e.type === "new" || e.type === "renewal" : metric === "acquisition" ? e.type === "new" : e.role === "churn";
    if (hit && matches(attrsOf(e), f)) out.push({ customerId: e.customerId, attrs: attrsOf(e), value: metric === "revenue" ? e.amountCents : 1 });
  }
  return out;
}

/** The customer's MRR at the end of d (0 when not active). */
export function customerMrrAt(l: Ledger, customerId: string, d: string): number {
  const s = stateAt(l.customers.get(customerId)?.states ?? [], d);
  return isLive(s, d) ? s.mrrCents : 0;
}

// Live customers on a day grouped by (segment, product, country): one customer scan per ledger + day, then any filter/grouping reads the few combos.
const comboCache = new WeakMap<Ledger, Map<string, { attrs: Attrs; n: number }[]>>();
function liveCombos(l: Ledger, d: string): { attrs: Attrs; n: number }[] {
  let m = comboCache.get(l);
  if (!m) comboCache.set(l, (m = new Map()));
  let out = m.get(d);
  if (!out) {
    if (m.size >= 512) m.clear(); // same bound as snapCache
    const by = new Map<string, { attrs: Attrs; n: number }>();
    for (const c of l.customers.values()) {
      const s = stateAt(c.states, d);
      if (!isLive(s, d)) continue;
      const k = `${s.attrs.segment}\t${s.attrs.product}\t${s.attrs.country}`;
      const hit = by.get(k);
      if (hit) hit.n++;
      else by.set(k, { attrs: s.attrs, n: 1 });
    }
    m.set(d, (out = [...by.values()]));
  }
  return out;
}

/**
 * Average monthly churn rate (%) per group over the whole months of r, filters AND-ed. Per month: churn events in the group / customers
 * of the group active the day before (months with no base are skipped). With no filter and a constant key this equals avgMonthlyChurn().
 */
export function avgChurnRates(l: Ledger, r: Range, key: (a: Attrs) => string, f: Filters = {}): Map<string, number | null> {
  const rates = new Map<string, number[]>();
  const last = r.end.slice(0, 7);
  // One pass over the ledger: churn counts per month per group (events are not rescanned per month).
  const byMonth = new Map<string, Map<string, number>>();
  const first = r.start.slice(0, 7);
  for (const e of l.events) {
    const m = e.date.slice(0, 7);
    if (e.role !== "churn" || m < first || m > last || !matches(attrsOf(e), f)) continue;
    let c = byMonth.get(m);
    if (!c) byMonth.set(m, (c = new Map()));
    const k = key(attrsOf(e));
    c.set(k, (c.get(k) ?? 0) + 1);
  }
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const range = { start: monthStart(m), end: monthEnd(m) };
    const churned = byMonth.get(m) ?? new Map<string, number>();
    const day = addDays(range.start, -1);
    const base = new Map<string, number>();
    for (const { attrs, n } of liveCombos(l, day)) {
      if (!matches(attrs, f)) continue;
      const k = key(attrs);
      base.set(k, (base.get(k) ?? 0) + n);
    }
    for (const [k, b] of base) rates.set(k, [...(rates.get(k) ?? []), ((churned.get(k) ?? 0) / b) * 100]);
    for (const k of churned.keys()) if (!rates.has(k)) rates.set(k, []);
  }
  return new Map([...rates].map(([k, v]) => [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null]));
}
