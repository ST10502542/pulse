// The ONLY home of metric definitions. Dashboard, drill-down, Ask Pulse and weekly reports call these; never re-derive.
// Pure: no DB, no Date.now. Money is integer cents; dates are workspace-local YYYY-MM-DD strings.
import { addDays, addMonths, monthEnd, monthStart } from "./dates";

export const SEGMENTS = ["SMB", "Mid-Market", "Enterprise"] as const;
export const EVENT_TYPES = ["trial", "new", "renewal", "churn"] as const;
export type Segment = (typeof SEGMENTS)[number];
export type EventType = (typeof EVENT_TYPES)[number];

export type Ev = {
  date: string;
  customerId: string;
  segment: Segment;
  product: string;
  country: string;
  type: EventType;
  amountCents: number;
};
export type Range = { start: string; end: string }; // inclusive local dates
export type Attrs = { segment: Segment; product: string; country: string };
export type Role = "acquisition" | "churn" | "renewal" | "reactivation" | "ignored" | "trial";
export type LEv = Ev & { prevMrrCents: number; wasActive: boolean; role: Role };
export type State = { date: string; active: boolean; mrrCents: number; attrs: Attrs };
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

const TYPE_ORDER: Record<EventType, number> = { trial: 0, new: 1, renewal: 2, churn: 3 };
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function buildLedger(input: Ev[]): Ledger {
  const sorted = [...input].sort(
    (a, b) =>
      cmp(a.date, b.date) || cmp(a.customerId, b.customerId) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.amountCents - b.amountCents,
  );
  const customers: Ledger["customers"] = new Map();
  const cur = new Map<string, { active: boolean; mrr: number; attrs: Attrs }>();
  const events: LEv[] = [];
  for (const e of sorted) {
    let c = customers.get(e.customerId);
    if (!c) customers.set(e.customerId, (c = { states: [] }));
    let s = cur.get(e.customerId);
    if (!s) cur.set(e.customerId, (s = { active: false, mrr: 0, attrs: { segment: e.segment, product: e.product, country: e.country } }));
    const prevMrrCents = s.mrr;
    const wasActive = s.active;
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
      } else {
        s.active = true;
        s.mrr = e.amountCents;
        s.attrs = { segment: e.segment, product: e.product, country: e.country };
      }
      c.states.push({ date: e.date, active: s.active, mrrCents: s.mrr, attrs: s.attrs });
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

export function mrrAt(l: Ledger, d: string): number {
  let sum = 0;
  for (const c of l.customers.values()) {
    const s = stateAt(c.states, d);
    if (s?.active) sum += s.mrrCents;
  }
  return sum;
}

export function activeAt(l: Ledger, d: string): number {
  let n = 0;
  for (const c of l.customers.values()) if (stateAt(c.states, d)?.active) n++;
  return n;
}

export function churn(l: Ledger, r: Range): { churned: number; base: number; rate: number | null } {
  let churned = 0;
  for (const e of l.events) if (e.role === "churn" && inRange(e.date, r)) churned++;
  const base = activeAt(l, addDays(r.start, -1));
  return { churned, base, rate: base === 0 ? null : (churned / base) * 100 };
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

/** n consecutive months ending at lastMonth, oldest first. */
export function monthRanges(lastMonth: string, n: number): { month: string; start: string; end: string }[] {
  return Array.from({ length: n }, (_, i) => {
    const month = addMonths(lastMonth, i - (n - 1));
    return { month, start: monthStart(month), end: monthEnd(month) };
  });
}
