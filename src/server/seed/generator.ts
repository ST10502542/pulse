// Pure demo-event generator (no DB). Deterministic per anchor month. Plants one story in the latest complete month (P)
// vs the month before (Q): revenue -8.4%, Enterprise acquisitions 47 -> 39 (-17%), churn 3.1% -> 4.8%.
import { fmtChange, fmtPct } from "@/lib/format";
import { addMonths, monthEnd, monthStart } from "@/server/domain/dates";
import { acquisitions, activeAt, buildLedger, changePct, churn, mrrAt, revenue, SEGMENTS, type Ev, type Segment } from "@/server/domain/metrics";
import { revenueBridge } from "@/server/insights/drivers";
import { mulberry32 } from "./data";

type Plan = { product: string; prices: number[] };
const CATALOG: Record<Segment, Plan[]> = {
  SMB: [
    { product: "Starter", prices: [49, 99] },
    { product: "Growth", prices: [199, 299] },
    { product: "Insights Add-on", prices: [79] },
  ],
  "Mid-Market": [
    { product: "Growth", prices: [499, 799] },
    { product: "Scale", prices: [1200, 1800] },
    { product: "Insights Add-on", prices: [249] },
  ],
  Enterprise: [
    { product: "Scale", prices: [2500, 3500] },
    { product: "Enterprise Suite", prices: [5000, 8000] },
    { product: "Insights Add-on", prices: [990] },
  ],
};
const COUNTRIES: [string, number][] = [
  ["US", 30], ["GB", 10], ["DE", 9], ["IN", 6], ["SG", 6], ["FR", 7], ["CA", 7], ["AU", 6], ["JP", 5], ["BR", 5], ["NL", 5], ["SE", 4],
];
const COUNTRY_TOTAL = COUNTRIES.reduce((n, [, w]) => n + w, 0);

// Tunables. shortcut: hand-calibrated so the planted story is honest (lost Enterprise deals >= 30% of the revenue drop);
// re-run tests/unit/demo-story.test.ts after changing any of them.
const CFG = {
  opening: 250, // opening-book customers at M0
  openingMix: [0.5, 0.3, 0.2] as const, // SMB / Mid / Ent
  newStart: { SMB: 30, "Mid-Market": 7, Enterprise: 12 } as Record<Segment, number>,
  newGrowth: { SMB: 0.015, "Mid-Market": 0.015, Enterprise: 0.064 } as Record<Segment, number>,
  churnP: { SMB: 0.032, "Mid-Market": 0.024, Enterprise: 0.014 } as Record<Segment, number>,
  entQ: 47,
  entP: 39,
  maxEntJump: 0.15,
  upRate: 0.03,
  downRate: 0.01,
  months: 24,
  annualShare: 0.3, // share of customers with billing="annual" (charged 12x once a year; MRR = charge / 12), which is why Revenue != MRR
};

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const pad = (n: number, w = 5) => String(n).padStart(w, "0");

type Cust = { id: string; segment: Segment; product: string; price: number; country: string; day: number; active: boolean; annual: boolean; first: number };
type NewRow = { segment: Segment; product: string; price: number; country: string; day: number; annual: boolean };
const charge = (c: { price: number; annual: boolean }) => c.price * 100 * (c.annual ? 12 : 1);

function attempt(anchor: string, salt: number): Ev[] {
  const rng = mulberry32(((20261009 ^ hash(anchor)) + salt * 7919) | 0);
  const int = (n: number) => Math.floor(rng() * n);
  const pick = <T>(a: readonly T[]) => a[int(a.length)];
  const range = (a: number, b: number) => a + rng() * (b - a);
  const country = () => {
    let r = rng() * COUNTRY_TOTAL;
    for (const [c, w] of COUNTRIES) if ((r -= w) < 0) return c;
    return "US";
  };
  const plan = (segment: Segment): { product: string; price: number } => {
    const p = pick(CATALOG[segment]);
    return { product: p.product, price: pick(p.prices) };
  };
  const newRow = (segment: Segment): NewRow => ({ segment, ...plan(segment), country: country(), day: 1 + int(28), annual: rng() < CFG.annualShare });
  const steps = (c: Cust) => CATALOG[c.segment].find((p) => p.product === c.product)!.prices;

  const months = Array.from({ length: CFG.months }, (_, i) => addMonths(anchor, i - (CFG.months - 1)));
  const Qi = CFG.months - 2;
  const Pi = CFG.months - 1;
  const events: Ev[] = [];
  const customers: Cust[] = [];
  let custSeq = 0;
  let trialSeq = 0;
  const date = (m: number, day: number) => `${months[m]}-${pad(day, 2)}`;
  const emit = (m: number, c: { id: string; segment: Segment; product: string; country: string; day: number; annual: boolean }, type: Ev["type"], amountCents: number) =>
    events.push({ date: date(m, c.day), customerId: c.id, segment: c.segment, product: c.product, country: c.country, type, amountCents, billing: c.annual ? "annual" : "monthly" });
  const addCustomer = (r: NewRow, m: number, type: "new" | "renewal") => {
    // D6.4: no annual plan renews in Q or P, so annual billing creates no timing swing in the planted comparison.
    if ((m - Qi) % 12 === 0 || (m - Pi) % 12 === 0) r.annual = false;
    const c: Cust = { id: `CUS-${pad(++custSeq)}`, ...r, active: true, first: m };
    customers.push(c);
    emit(m, c, type, charge(c));
    return c;
  };
  const trials = (m: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const segment = pick(SEGMENTS);
      const day = 1 + int(28);
      const p = plan(segment);
      events.push({ date: date(m, day), customerId: `TRL-${pad(++trialSeq)}`, segment, product: p.product, country: country(), type: "trial", amountCents: 0 });
    }
  };

  // Opening book: active at M0 via renewal rows (no `new`).
  for (let i = 0; i < CFG.opening; i++) {
    const r = rng();
    const segment = r < CFG.openingMix[0] ? SEGMENTS[0] : r < CFG.openingMix[0] + CFG.openingMix[1] ? SEGMENTS[1] : SEGMENTS[2];
    customers.push({ id: `CUS-${pad(++custSeq)}`, segment, ...plan(segment), country: country(), day: 1 + int(28), active: true, annual: false, first: 0 });
  }

  const newCounts = (m: number, prevEnt: number): Record<Segment, number> => {
    const out = {} as Record<Segment, number>;
    for (const s of SEGMENTS) out[s] = Math.max(1, Math.round(CFG.newStart[s] * (1 + CFG.newGrowth[s]) ** m * range(0.9, 1.1)));
    if (m === Qi) out.Enterprise = CFG.entQ;
    else if (prevEnt > 0) {
      const [lo, hi] = [Math.ceil(prevEnt * (1 - CFG.maxEntJump)), Math.floor(prevEnt * (1 + CFG.maxEntJump))];
      out.Enterprise = Math.min(Math.max(out.Enterprise, lo), hi);
      if (m === Qi - 1) out.Enterprise = Math.min(Math.max(out.Enterprise, 43), 51); // keeps the step into Q (47) under 15%
    }
    return out;
  };

  const weightedPick = (pool: Cust[], n: number, weight: (c: Cust) => number): Cust[] =>
    pool
      .map((c) => ({ c, k: Math.log(rng() || 1e-12) / weight(c) }))
      .sort((a, b) => b.k - a.k)
      .slice(0, n)
      .map((x) => x.c);

  /** Smallest churn count whose displayed rate equals `shown` (e.g. "3.1%"). */
  const churnCount = (base: number, shown: string) => {
    for (let c = 1; c <= base; c++) if (fmtPct((100 * c) / base) === shown) return c;
    throw new Error(`demo calibration failed: no churn count for ${shown} at base ${base}`);
  };

  let prevEnt = 0;
  let qNew: NewRow[] = [];
  let qTrials = 0;

  for (let m = 0; m < CFG.months; m++) {
    const start = customers.filter((c) => c.active); // active at the start of the month
    const due = start.filter((c) => !c.annual || (m - c.first) % 12 === 0); // annual customers bill (and can churn) once a year
    const jitter = range(0.9, 1.1);
    const normal = m < Qi;

    // 1. Churn / renewal of customers already active.
    let churners: Set<Cust>;
    if (normal) {
      churners = new Set(due.filter((c) => rng() < CFG.churnP[c.segment] * jitter * (c.annual ? 12 : 1)));
    } else if (m === Qi) {
      churners = new Set(weightedPick(due, churnCount(start.length, "3.1%"), (c) => CFG.churnP[c.segment]));
    } else {
      churners = new Set(); // P: chosen after the new rows are known (revenue target)
    }
    if (m === Pi) {
      const cP = churnCount(start.length, "4.8%");
      const qRev = events.filter((e) => e.date >= monthStart(months[Qi]) && e.date <= monthEnd(months[Qi]) && (e.type === "new" || e.type === "renewal")).reduce((n, e) => n + e.amountCents, 0);
      const baseRenewals = due.reduce((n, c) => n + charge(c), 0);
      const newP = qNewForP(qNew).reduce((n, r) => n + r.price * 100, 0); // Q/P new rows are always monthly plans
      const wantSum = baseRenewals + newP - Math.round(qRev * 0.916); // sum of churners' MRR that lands exactly on -8.4%
      churners = chooseP(due, cP, wantSum, baseRenewals + newP, qRev);
    }
    for (const c of due) {
      if (churners.has(c)) {
        emit(m, c, "churn", 0);
        c.active = false;
        continue;
      }
      if (normal) {
        const prices = steps(c);
        const i = prices.indexOf(c.price);
        const r = rng();
        if (r < CFG.upRate && i < prices.length - 1) c.price = prices[i + 1];
        else if (r > 1 - CFG.downRate && i > 0) c.price = prices[i - 1];
      }
      emit(m, c, "renewal", charge(c));
    }

    // 2. New customers and trials.
    if (m === Pi) {
      for (const r of qNewForP(qNew)) addCustomer({ ...r, country: country() }, m, "new");
      trials(m, qTrials);
    } else {
      const counts = newCounts(m, prevEnt);
      prevEnt = counts.Enterprise;
      const rows: NewRow[] = [];
      for (const s of SEGMENTS) for (let i = 0; i < counts[s]; i++) rows.push(newRow(s));
      if (m === Qi) {
        // The 8 largest Enterprise deals sit last, so the 39 that repeat in P are the smaller ones ("lost the big deals").
        for (const r of rows) r.annual = false; // keeps Q and P new revenue exact (P copies Q)
        const ent = rows.filter((r) => r.segment === "Enterprise").sort((a, b) => a.price - b.price);
        for (const r of ent.slice(-(CFG.entQ - CFG.entP))) Object.assign(r, { product: "Enterprise Suite", price: 8000 }); // the lost deals were the biggest
        qNew = [...rows.filter((r) => r.segment !== "Enterprise"), ...ent];
      }
      for (const r of m === Qi ? qNew : rows) addCustomer(r, m, "new");
      const nTrials = Math.max(1, Math.round(rows.length / range(0.25, 0.33)));
      trials(m, nTrials);
      if (m === Qi) qTrials = nTrials;
    }
  }

  /** P copies Q's SMB and Mid rows exactly and the first 39 (smallest) Enterprise rows. */
  function qNewForP(rows: NewRow[]) {
    let ent = 0;
    return rows.filter((r) => r.segment !== "Enterprise" || ++ent <= CFG.entP);
  }

  /** Hill-climb: swap one churner for one non-churner until the revenue change displays "-8.4%". */
  function chooseP(start: Cust[], count: number, wantSum: number, revWithoutChurn: number, qRev: number): Set<Cust> {
    const shows = (sum: number) => fmtChange(changePct(revWithoutChurn - sum, qRev)) === "-8.4%";
    const mrr = charge;
    const chosen = weightedPick(start, count, (c) => (c.segment === "Enterprise" ? 3 : 1));
    const inSet = new Set(chosen);
    const rest = start.filter((c) => !inSet.has(c));
    let sum = chosen.reduce((n, c) => n + mrr(c), 0);
    for (let step = 0; step < 20_000 && !shows(sum); step++) {
      const i = int(chosen.length);
      let best = -1;
      let bestGap = Math.abs(sum - wantSum);
      for (let k = 0; k < 200; k++) {
        const j = int(rest.length);
        const gap = Math.abs(sum - mrr(chosen[i]) + mrr(rest[j]) - wantSum);
        if (gap < bestGap) {
          bestGap = gap;
          best = j;
        }
      }
      if (best >= 0) {
        sum += mrr(rest[best]) - mrr(chosen[i]);
        [chosen[i], rest[best]] = [rest[best], chosen[i]];
      }
    }
    if (!shows(sum)) throw new Error("demo calibration failed: revenue target not reached");
    return new Set(chosen);
  }

  selfCheck(events, months, Qi, Pi);
  return events;
}

/** Throws `demo calibration failed: ...` unless every planted display and structural promise holds. */
function selfCheck(events: Ev[], months: string[], Qi: number, Pi: number) {
  const fail = (why: string): never => {
    throw new Error(`demo calibration failed: ${why}`);
  };
  const l = buildLedger(events);
  const range = (i: number) => ({ start: monthStart(months[i]), end: monthEnd(months[i]) });
  const [rq, rp] = [range(Qi), range(Pi)];
  const chg = changePct(revenue(l, rp), revenue(l, rq));
  if (fmtChange(chg) !== "-8.4%") fail(`revenue ${fmtChange(chg)}`);
  const [aq, ap] = [acquisitions(l, rq).bySegment.Enterprise, acquisitions(l, rp).bySegment.Enterprise];
  if (aq !== CFG.entQ || ap !== CFG.entP || fmtChange(changePct(ap, aq)) !== "-17%") fail(`enterprise acquisitions ${aq} -> ${ap}`);
  const [cq, cp] = [churn(l, rq).rate, churn(l, rp).rate];
  if (cq === null || cp === null || fmtPct(cq) !== "3.1%" || fmtPct(cp) !== "4.8%") fail(`churn ${cq} -> ${cp}`);
  // Calibration only (not the Ask bridge): Enterprise new-deal dollars in Q minus P (the lost big deals) must be >= MIN_ACQ_SHARE of the revenue drop Q -> P.
  const entMrr = (r: { start: string; end: string }) =>
    events.filter((e) => e.type === "new" && e.segment === "Enterprise" && e.date >= r.start && e.date <= r.end).reduce((n, e) => n + e.amountCents, 0);
  const drop = revenue(l, rq) - revenue(l, rp);
  if ((entMrr(rq) - entMrr(rp)) / drop < MIN_ACQ_SHARE) fail(`lost enterprise acquisition is only ${(((entMrr(rq) - entMrr(rp)) / drop) * 100).toFixed(1)}% of the drop`);
  // D6.4/D6.5: under the billed-revenue bridge, churn is the largest negative line, annual timing is < 10% of the change, and new-customer revenue fell.
  const b = revenueBridge(l, rp, rq);
  const line = (k: string) => b.lines.find((x) => x.key === k)!.cents;
  if (Math.abs(line("timing")) >= 0.1 * Math.abs(b.totalChange)) fail(`annual timing is ${line("timing")} of ${b.totalChange}`);
  if (b.lines.some((x) => x.key !== "churn" && x.cents <= line("churn"))) fail("churn is not the largest negative line");
  const newBy = (k: "new") => b.lines.filter((x) => x.key.startsWith(`${k}:`));
  const newQ = events.filter((e) => e.type === "new" && e.date >= rq.start && e.date <= rq.end).reduce((n, e) => n + e.amountCents, 0);
  if (newBy("new").reduce((n, x) => n + x.cents, 0) >= newQ) fail("new-customer revenue did not fall");
  months.forEach((mo, i) => {
    const r = range(i);
    const inMonth = events.filter((e) => e.date >= r.start && e.date <= r.end);
    for (const t of ["trial", "new", "renewal", "churn"] as const) if (!inMonth.some((e) => e.type === t)) fail(`${mo} has no ${t} rows`);
    if (revenue(l, r) <= 0) fail(`${mo} has no revenue`);
  });
  const mrrP = mrrAt(l, range(Pi).end);
  if (Math.abs(revenue(l, rp) - mrrP) / mrrP < MIN_REV_MRR_GAP) fail("revenue and MRR are too close to tell apart");
  if (mrrAt(l, monthEnd(months[Qi - 1])) <= mrrAt(l, monthEnd(months[0]))) fail("MRR did not grow");
  if (activeAt(l, monthEnd(months[Qi - 1])) < 1000) fail("base below 1000 customers");
  if (events.length > 150_000) fail("too many rows");
}

export const MIN_ACQ_SHARE = 0.3;
const MIN_REV_MRR_GAP = 0.02;

/** 24 months of events ending at `anchorMonth` (YYYY-MM). Same anchor -> identical output. */
export function generateDemoEvents(anchorMonth: string): Ev[] {
  let last: unknown;
  for (let salt = 0; salt < 12; salt++) {
    try {
      return attempt(anchorMonth, salt);
    } catch (e) {
      last = e; // an unlucky seed can miss a target; the next salt is just as deterministic
    }
  }
  throw last;
}
