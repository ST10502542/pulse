import { describe, expect, it } from "vitest";
import { buildLedger, countryPerformance, customerRevenue, mrrMovements, type Ev } from "@/server/domain/metrics";
import { monthPeriod } from "@/server/domain/period";
import { revenueBridge } from "@/server/insights/drivers";
import { generateDemoEvents } from "@/server/seed/generator";
import { mulberry32 } from "@/server/seed/data";
import { resolvePeriod } from "@/server/domain/period";
import { ev } from "../helpers";

const line = (b: ReturnType<typeof revenueBridge>, k: string) => b.lines.find((x) => x.key === k)!.cents;
const sum = (b: ReturnType<typeof revenueBridge>) => b.lines.reduce((s, x) => s + x.cents, 0);

describe("revenueBridge is additive to the cent (AC-S4-4)", () => {
  it("demo: 1m, 3m, 12m", () => {
    const l = buildLedger(generateDemoEvents("2026-09"));
    for (const key of ["1m", "3m", "12m"] as const) {
      const p = resolvePeriod(key, "2026-10-09");
      const b = revenueBridge(l, p.cur, p.prev);
      expect(sum(b)).toBe(b.totalChange);
    }
  });

  it("50 seeded random fixtures (monthly + annual, churn, reactivation, plan changes)", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rnd = mulberry32(seed);
      const events: Ev[] = [];
      for (let c = 0; c < 40; c++) {
        const id = `C${c}`;
        const annual = rnd() < 0.4;
        const segment = (["SMB", "Mid-Market", "Enterprise"] as const)[Math.floor(rnd() * 3)];
        let price = 1200 * (1 + Math.floor(rnd() * 5));
        for (let m = 1; m <= 8; m++) {
          const r = rnd();
          const date = `2026-${String(m).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 27)).padStart(2, "0")}`;
          if (r < 0.1) events.push(ev({ date, customerId: id, type: "churn", segment }));
          else if (r < 0.2) events.push(ev({ date, customerId: id, type: "trial", segment }));
          else if (r < 0.45) {
            if (rnd() < 0.3) price = Math.max(100, price + (rnd() < 0.5 ? -100 : 100));
            events.push(ev({ date, customerId: id, type: rnd() < 0.5 ? "new" : "renewal", segment, amountCents: annual ? price * 12 : price, billing: annual ? "annual" : "monthly" }));
          }
        }
      }
      const l = buildLedger(events);
      const b = revenueBridge(l, { start: "2026-06-01", end: "2026-08-31" }, { start: "2026-03-01", end: "2026-05-31" });
      expect(sum(b), `seed ${seed}`).toBe(b.totalChange);
    }
  });

  it("new customers by segment, churn, and price changes from renewal deltas", () => {
    const l = buildLedger([
      ev({ date: "2026-07-05", customerId: "UP", type: "renewal", amountCents: 10_000 }),
      ev({ date: "2026-08-05", customerId: "UP", type: "renewal", amountCents: 15_000 }),
      ev({ date: "2026-07-06", customerId: "DOWN", type: "renewal", amountCents: 20_000 }),
      ev({ date: "2026-08-06", customerId: "DOWN", type: "renewal", amountCents: 12_000 }),
      ev({ date: "2026-07-07", customerId: "GONE", type: "renewal", amountCents: 7_000 }),
      ev({ date: "2026-08-07", customerId: "GONE", type: "churn" }),
      ev({ date: "2026-08-08", customerId: "NEWBIE", type: "new", segment: "Enterprise", amountCents: 50_000 }),
    ]);
    const p = monthPeriod("2026-08");
    const b = revenueBridge(l, p.cur, p.prev);
    expect(line(b, "expansion")).toBe(5_000);
    expect(line(b, "contraction")).toBe(-8_000);
    expect(line(b, "churn")).toBe(-7_000);
    expect(line(b, "new:Enterprise")).toBe(50_000);
    expect(b.totalChange).toBe(77_000 - 37_000);
    expect(sum(b)).toBe(b.totalChange);
    const mv = mrrMovements(l, p.cur);
    expect(mv.expansion).toEqual({ count: 1, mrr: 5_000 });
    expect(mv.contraction).toEqual({ count: 1, mrr: 8_000 });
    expect(mv.churn).toEqual({ count: 1, mrr: 7_000 });
    expect(mv.newBySegment.Enterprise).toEqual({ count: 1, mrr: 50_000 });
  });

  it("annual renewals are timing, not expansion or churn (D1/D4)", () => {
    // Annual customer billed in July (prev) at 12 000.00; nothing in August (covered) -> retained, "timing"
    const l = buildLedger([
      ev({ date: "2026-07-10", customerId: "ANN", type: "renewal", amountCents: 1_200_000, billing: "annual" }),
      ev({ date: "2026-08-10", customerId: "MON", type: "renewal", amountCents: 10_000 }),
      ev({ date: "2026-07-10", customerId: "MON", type: "renewal", amountCents: 10_000 }),
    ]);
    const p = monthPeriod("2026-08");
    const b = revenueBridge(l, p.cur, p.prev);
    expect(line(b, "timing")).toBe(-1_200_000);
    expect(line(b, "churn")).toBe(0);
    expect(line(b, "contraction")).toBe(0);
    expect(sum(b)).toBe(b.totalChange);
    // the same annual customer renewing a year later at the same price is no MRR movement
    const l2 = buildLedger([
      ev({ date: "2026-07-10", customerId: "ANN", type: "renewal", amountCents: 1_200_000, billing: "annual" }),
      ev({ date: "2027-07-10", customerId: "ANN", type: "renewal", amountCents: 1_200_000, billing: "annual" }),
    ]);
    const m = mrrMovements(l2, { start: "2027-07-01", end: "2027-07-31" });
    expect(m.expansion.count + m.contraction.count + m.reactivation.count + m.churn.count).toBe(0);
  });
});

describe("customerRevenue / countryPerformance", () => {
  const l = buildLedger([
    ev({ date: "2026-08-01", customerId: "A", type: "renewal", amountCents: 100, country: "US" }),
    ev({ date: "2026-08-02", customerId: "A", type: "renewal", amountCents: 50, country: "US" }),
    ev({ date: "2026-08-03", customerId: "B", type: "renewal", amountCents: 50, country: "DE" }),
    ev({ date: "2026-08-04", customerId: "C", type: "renewal", amountCents: 50, country: "AU" }),
    ev({ date: "2026-07-03", customerId: "B", type: "renewal", amountCents: 25, country: "DE" }),
    ev({ date: "2026-07-03", customerId: "T", type: "trial", country: "FR" }),
  ]);
  it("sums per customer", () => {
    const m = customerRevenue(l, { start: "2026-08-01", end: "2026-08-31" });
    expect(m.get("A")).toBe(150);
    expect(m.get("T")).toBeUndefined();
  });
  it("ranks countries by revenue then code; zero-revenue excluded", () => {
    const rows = countryPerformance(l, { start: "2026-08-01", end: "2026-08-31" }, { start: "2026-07-01", end: "2026-07-31" });
    expect(rows.map((r) => r.code)).toEqual(["US", "AU", "DE"]);
    expect(rows[2].changePct).toBe(100);
    expect(rows[0].changePct).toBeNull();
    expect(rows.reduce((s, r) => s + r.sharePct, 0)).toBeCloseTo(100, 6);
  });
});
