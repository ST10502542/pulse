import { describe, expect, it } from "vitest";
import { fmtChange, fmtPct } from "@/lib/format";
import { addMonths } from "@/server/domain/dates";
import { generateDemoEvents } from "@/server/seed/generator";

// Independent recompute straight from the raw rows (deliberately NOT using domain/metrics.ts).
function recompute(anchor: string) {
  const rows = generateDemoEvents(anchor);
  const P = anchor;
  const Q = addMonths(anchor, -1);
  const inMonth = (e: { date: string }, m: string) => e.date.slice(0, 7) === m;
  const revenue = (m: string) => rows.filter((e) => inMonth(e, m) && (e.type === "new" || e.type === "renewal")).reduce((n, e) => n + e.amountCents, 0);
  const entNew = (m: string) => rows.filter((e) => inMonth(e, m) && e.type === "new" && e.segment === "Enterprise");

  // Walk rows in date order; track who is active and what they pay.
  const sorted = [...rows].filter((e) => e.type !== "trial").sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const active = new Map<string, number>();
  const stat: Record<string, { base: number; churned: number; churnMrr: number }> = {};
  let month = "";
  for (const e of sorted) {
    const m = e.date.slice(0, 7);
    if (m !== month) {
      month = m;
      stat[m] = { base: active.size, churned: 0, churnMrr: 0 };
    }
    if (e.type === "churn") {
      if (active.has(e.customerId)) {
        stat[m].churned++;
        stat[m].churnMrr += active.get(e.customerId)!;
        active.delete(e.customerId);
      }
    } else active.set(e.customerId, e.billing === "annual" ? e.amountCents / 12 : e.amountCents); // monthly equivalent
  }
  const rate = (m: string) => (100 * stat[m].churned) / stat[m].base;
  return { revQ: revenue(Q), revP: revenue(P), entQ: entNew(Q), entP: entNew(P), rateQ: rate(Q), rateP: rate(P), stat, P, Q };
}

describe.each(["2026-09", "2027-01", "2028-02"])("planted demo story, anchor %s", (anchor) => {
  const r = recompute(anchor);

  it("revenue -8.4%, enterprise acquisitions 47 -> 39 (-17%), churn 3.1% -> 4.8%", () => {
    expect(fmtChange(((r.revP - r.revQ) / r.revQ) * 100)).toBe("-8.4%");
    expect([r.entQ.length, r.entP.length]).toEqual([47, 39]);
    expect(fmtChange(((39 - 47) / 47) * 100)).toBe("-17%");
    expect(fmtPct(r.rateQ)).toBe("3.1%");
    expect(fmtPct(r.rateP)).toBe("4.8%");
  });

  it("lost enterprise acquisition is a material driver (>= 30% of the drop) and churn drives the rest", () => {
    const sum = (rows: { amountCents: number }[]) => rows.reduce((n, e) => n + e.amountCents, 0);
    const drop = r.revQ - r.revP;
    const lost = sum(r.entQ) - sum(r.entP);
    expect(lost / drop).toBeGreaterThanOrEqual(0.3);
    // Both drivers push revenue down, so the sentence names exactly these two.
    expect(r.stat[r.P].churnMrr).toBeGreaterThan(r.stat[r.Q].churnMrr);
    expect((r.stat[r.P].churnMrr - r.stat[r.Q].churnMrr) / drop).toBeGreaterThan(0.3);
  });
});
