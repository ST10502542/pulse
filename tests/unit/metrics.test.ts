import { describe, expect, it } from "vitest";
import { fmtChange, fmtNum1, fmtPct, fmtPts, fmtRateChange, formatMoney, round1 } from "@/lib/format";
import {
  acquisitions,
  activeAt,
  avgMonthlyChurn,
  buildLedger,
  changePct,
  churn,
  conversion,
  dollarsToCents,
  monthRanges,
  mrrAt,
  pointsChange,
  revenue,
} from "@/server/domain/metrics";
import { ev } from "../helpers";

const SEP = { start: "2026-09-01", end: "2026-09-30" };
const AUG = { start: "2026-08-01", end: "2026-08-31" };

describe("annual billing (D1)", () => {
  const l = buildLedger([
    ev({ date: "2026-03-15", customerId: "A", type: "new", amountCents: 120_000, billing: "annual" }),
    ev({ date: "2026-04-01", customerId: "M", type: "new", amountCents: 10_000 }),
  ]);

  it("revenue counts the billed amount, MRR counts amount / 12", () => {
    expect(revenue(l, { start: "2026-03-01", end: "2026-03-31" })).toBe(120_000);
    expect(mrrAt(l, "2026-03-31")).toBe(10_000);
    expect(mrrAt(l, "2026-04-30")).toBe(20_000);
  });

  it("stays active for 12 months after billing, with no churn in between", () => {
    expect(activeAt(l, "2027-03-14")).toBe(2);
    expect(activeAt(l, "2027-03-15")).toBe(1); // coverage ended
    expect(churn(l, { start: "2026-04-01", end: "2027-03-31" }).churned).toBe(0);
  });

  it("billing again on the expiry day is a renewal and extends coverage 12 months", () => {
    const r = buildLedger([
      ev({ date: "2026-03-15", customerId: "A", type: "new", amountCents: 120_000, billing: "annual" }),
      ev({ date: "2027-03-15", customerId: "A", type: "renewal", amountCents: 240_000, billing: "annual" }),
    ]);
    expect(r.events[1]).toMatchObject({ role: "renewal", prevMrrCents: 10_000 });
    expect(mrrAt(r, "2027-12-31")).toBe(20_000);
    expect(activeAt(r, "2028-03-14")).toBe(1);
  });

  it("a churn event inside the term ends coverage; a lapsed annual customer renews as a reactivation", () => {
    const c = buildLedger([
      ev({ date: "2026-03-15", customerId: "A", type: "new", amountCents: 120_000, billing: "annual" }),
      ev({ date: "2026-08-01", customerId: "A", type: "churn" }),
    ]);
    expect(activeAt(c, "2026-08-02")).toBe(0);
    const lapsed = buildLedger([
      ev({ date: "2026-03-15", customerId: "A", type: "new", amountCents: 120_000, billing: "annual" }),
      ev({ date: "2027-05-01", customerId: "A", type: "renewal", amountCents: 120_000, billing: "annual" }),
    ]);
    expect(lapsed.events[1].role).toBe("reactivation");
  });
});

describe("avgMonthlyChurn (D2)", () => {
  it("is the mean of the monthly rates, equals churn() for one month", () => {
    const base = Array.from({ length: 10 }, (_, i) => ev({ date: "2026-07-01", customerId: `C${i}`, type: "new", amountCents: 100 }));
    const l = buildLedger([
      ...base,
      ev({ date: "2026-08-10", customerId: "C0", type: "churn" }), // Aug 1/10 = 10%
      ev({ date: "2026-09-10", customerId: "C1", type: "churn" }), // Sep 1/9 = 11.11%
      ev({ date: "2026-09-11", customerId: "C2", type: "churn" }), // Sep 2/9
    ]);
    expect(avgMonthlyChurn(l, AUG)).toBeCloseTo(churn(l, AUG).rate!, 9);
    expect(avgMonthlyChurn(l, { start: "2026-08-01", end: "2026-09-30" })).toBeCloseTo((10 + (2 / 9) * 100) / 2, 9);
    expect(avgMonthlyChurn(l, { start: "2020-01-01", end: "2020-02-29" })).toBeNull();
  });
});

describe("metrics", () => {
  it("revenue sums new + renewal rows only", () => {
    const l = buildLedger([
      ev({ date: "2026-09-02", customerId: "A", type: "new", amountCents: 100 }),
      ev({ date: "2026-09-10", customerId: "B", type: "renewal", amountCents: 250 }),
      ev({ date: "2026-09-11", customerId: "C", type: "trial" }),
      ev({ date: "2026-09-12", customerId: "B", type: "churn" }),
      ev({ date: "2026-10-01", customerId: "A", type: "renewal", amountCents: 999 }),
    ]);
    expect(revenue(l, SEP)).toBe(350);
  });

  it("MRR uses the latest amount; same-day double renewal -> larger MRR, revenue counts both", () => {
    const l = buildLedger([
      ev({ date: "2026-08-05", customerId: "A", type: "new", amountCents: 100 }),
      ev({ date: "2026-09-05", customerId: "A", type: "renewal", amountCents: 300 }),
      ev({ date: "2026-09-05", customerId: "A", type: "renewal", amountCents: 200 }),
    ]);
    expect(mrrAt(l, "2026-08-31")).toBe(100);
    expect(mrrAt(l, "2026-09-30")).toBe(300);
    expect(revenue(l, SEP)).toBe(500);
  });

  it("churn without a prior new is ignored and warned about via role", () => {
    const l = buildLedger([ev({ date: "2026-09-05", customerId: "Z", type: "churn" })]);
    expect(l.events[0].role).toBe("ignored");
    expect(activeAt(l, "2026-09-30")).toBe(0);
    expect(churn(l, SEP).churned).toBe(0);
  });

  it("churn then new = active again + a second acquisition", () => {
    const l = buildLedger([
      ev({ date: "2026-07-01", customerId: "A", type: "new", amountCents: 100 }),
      ev({ date: "2026-08-10", customerId: "A", type: "churn" }),
      ev({ date: "2026-09-10", customerId: "A", type: "new", amountCents: 150 }),
    ]);
    expect(activeAt(l, "2026-08-31")).toBe(0);
    expect(activeAt(l, "2026-09-30")).toBe(1);
    expect(mrrAt(l, "2026-09-30")).toBe(150);
    expect(l.events.filter((e) => e.role === "acquisition")).toHaveLength(2);
    expect(acquisitions(l, SEP).total).toBe(1);
  });

  it("renewal without a prior new is active (reactivation role) but not an acquisition", () => {
    const l = buildLedger([ev({ date: "2026-09-05", customerId: "R", type: "renewal", amountCents: 400, segment: "Enterprise" })]);
    expect(l.events[0].role).toBe("reactivation");
    expect(activeAt(l, "2026-09-30")).toBe(1);
    expect(mrrAt(l, "2026-09-30")).toBe(400);
    expect(acquisitions(l, SEP).total).toBe(0);
    expect(revenue(l, SEP)).toBe(400);
  });

  it("a second new row for an active customer is a plan change, not an acquisition role", () => {
    const l = buildLedger([
      ev({ date: "2026-08-01", customerId: "A", type: "new", amountCents: 100 }),
      ev({ date: "2026-09-01", customerId: "A", type: "new", amountCents: 200 }),
    ]);
    expect(l.events[1]).toMatchObject({ role: "renewal", prevMrrCents: 100 });
    expect(mrrAt(l, "2026-09-30")).toBe(200);
    expect(acquisitions(l, SEP).total).toBe(1); // counts `new` ROWS (story Q6)
  });

  it("churn rate: base is customers active the day before the range; base 0 -> null", () => {
    const l = buildLedger([
      ev({ date: "2026-07-01", customerId: "A", type: "new" }),
      ev({ date: "2026-07-01", customerId: "B", type: "new" }),
      ev({ date: "2026-07-01", customerId: "C", type: "new" }),
      ev({ date: "2026-07-01", customerId: "D", type: "new" }),
      ev({ date: "2026-09-10", customerId: "A", type: "churn" }),
      ev({ date: "2026-09-12", customerId: "NEW", type: "new" }),
    ]);
    expect(churn(l, SEP)).toEqual({ churned: 1, base: 4, rate: 25 });
    expect(churn(l, AUG)).toEqual({ churned: 0, base: 4, rate: 0 });
    expect(churn(buildLedger([]), SEP)).toEqual({ churned: 0, base: 0, rate: null });
  });

  it("conversion: new rows / trial rows; trials 0 -> null", () => {
    const l = buildLedger([
      ev({ date: "2026-09-01", customerId: "T1", type: "trial" }),
      ev({ date: "2026-09-02", customerId: "T2", type: "trial" }),
      ev({ date: "2026-09-03", customerId: "T3", type: "trial" }),
      ev({ date: "2026-09-04", customerId: "T4", type: "trial" }),
      ev({ date: "2026-09-05", customerId: "N1", type: "new" }),
    ]);
    expect(conversion(l, SEP)).toEqual({ news: 1, trials: 4, rate: 25 });
    expect(conversion(l, AUG).rate).toBeNull();
  });

  it("acquisitions by segment", () => {
    const l = buildLedger([
      ev({ date: "2026-09-01", customerId: "A", type: "new", segment: "Enterprise" }),
      ev({ date: "2026-09-02", customerId: "B", type: "new", segment: "Enterprise" }),
      ev({ date: "2026-09-03", customerId: "C", type: "new", segment: "SMB" }),
    ]);
    expect(acquisitions(l, SEP)).toEqual({ total: 3, bySegment: { SMB: 1, "Mid-Market": 0, Enterprise: 2 } });
  });

  it("changePct / pointsChange: null when the previous value is 0 or missing (AC-S3-6)", () => {
    expect(changePct(110, 100)).toBeCloseTo(10);
    expect(changePct(5, 0)).toBeNull();
    expect(changePct(5, null)).toBeNull();
    expect(changePct(null, 5)).toBeNull();
    expect(pointsChange(4.8, 3.1)).toBeCloseTo(1.7);
    expect(pointsChange(null, 3)).toBeNull();
  });

  it("monthRanges ends at the last month, oldest first", () => {
    const r = monthRanges("2026-02", 3);
    expect(r.map((m) => m.month)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(r[2]).toEqual({ month: "2026-02", start: "2026-02-01", end: "2026-02-28" });
  });

  it("dollarsToCents", () => {
    expect(dollarsToCents("12")).toBe(1200);
    expect(dollarsToCents("12.5")).toBe(1250);
    expect(dollarsToCents("0.07")).toBe(7);
  });
});

describe("format", () => {
  it("rounds symmetrically and never shows -0", () => {
    expect(round1(-8.45)).toBe(-8.5);
    expect(round1(8.45)).toBe(8.5);
    expect(fmtNum1(17)).toBe("17");
    expect(fmtNum1(8.4)).toBe("8.4");
    expect(fmtNum1(-0.01)).toBe("0");
    expect(fmtPct(3.1)).toBe("3.1%");
  });

  it("fmtChange", () => {
    expect(fmtChange(null)).toBe("n/a");
    expect(fmtChange(0)).toBe("0%");
    expect(fmtChange(-0.04)).toBe("0%");
    expect(fmtChange(8.4)).toBe("+8.4%");
    expect(fmtChange(-8.4)).toBe("-8.4%");
    expect(fmtChange(-8.449)).toBe("-8.4%");
    expect(fmtChange(-8.45)).toBe("-8.5%");
    expect(fmtChange(((39 - 47) / 47) * 100)).toBe("-17%");
  });

  it("fmtPts / fmtRateChange / formatMoney", () => {
    expect(fmtPts(1.7)).toBe("+1.7 pts");
    expect(fmtPts(-0.3)).toBe("-0.3 pts");
    expect(fmtPts(0.02)).toBe("0 pts");
    expect(fmtPts(null)).toBe("n/a");
    expect(fmtRateChange(3.1, 4.8)).toBe("3.1% → 4.8% (+1.7 pts)");
    expect(fmtRateChange(null, 4.8)).toBe("n/a → 4.8% (n/a)");
    expect(formatMoney(123456789)).toBe("$1,234,567.89");
    expect(formatMoney(5)).toBe("$0.05");
  });
});
