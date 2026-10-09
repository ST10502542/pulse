import { describe, expect, it } from "vitest";
import { addMonths, monthEnd } from "@/server/domain/dates";
import { buildLedger, mrrAt, revenue } from "@/server/domain/metrics";
import { generateDemoEvents } from "@/server/seed/generator";

const ANCHOR = "2026-09";
const rows = generateDemoEvents(ANCHOR);

describe("generateDemoEvents", () => {
  it("is deterministic per anchor (AC-S2-2) and differs between anchors", () => {
    expect(generateDemoEvents(ANCHOR)).toEqual(rows);
    expect(generateDemoEvents("2026-08")).not.toEqual(rows);
  });

  it("covers 24 months, 3 segments, 5 products, 12 countries, 4 event types (AC-S2-1)", () => {
    expect(new Set(rows.map((e) => e.date.slice(0, 7))).size).toBe(24);
    expect(rows.every((e) => e.date.slice(0, 7) <= ANCHOR)).toBe(true);
    expect(new Set(rows.map((e) => e.segment)).size).toBe(3);
    expect(new Set(rows.map((e) => e.product)).size).toBe(5);
    expect(new Set(rows.map((e) => e.country)).size).toBe(12);
    expect(new Set(rows.map((e) => e.type)).size).toBe(4);
  });

  it("every month has all event types and revenue; MRR grows M0 -> M21 (AC-S2-4)", () => {
    const l = buildLedger(rows);
    for (let i = 0; i < 24; i++) {
      const month = addMonths(ANCHOR, i - 23);
      const inMonth = rows.filter((e) => e.date.slice(0, 7) === month);
      for (const t of ["trial", "new", "renewal", "churn"]) expect(inMonth.some((e) => e.type === t), `${month} ${t}`).toBe(true);
      expect(revenue(l, { start: `${month}-01`, end: monthEnd(month) })).toBeGreaterThan(0);
    }
    expect(mrrAt(l, monthEnd(addMonths(ANCHOR, -2)))).toBeGreaterThan(mrrAt(l, monthEnd(addMonths(ANCHOR, -23))));
  });

  it("Revenue and MRR differ in every month of the last year (annual plans billed upfront)", () => {
    const l = buildLedger(rows);
    expect(rows.some((e) => e.billing === "annual" && e.type === "renewal")).toBe(true);
    const share = new Set(rows.filter((e) => e.billing === "annual").map((e) => e.customerId)).size / new Set(rows.filter((e) => e.type !== "trial").map((e) => e.customerId)).size;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.4);
    for (let i = 12; i < 24; i++) {
      const month = addMonths(ANCHOR, i - 23);
      const rev = revenue(l, { start: `${month}-01`, end: monthEnd(month) });
      expect(rev, month).not.toBe(mrrAt(l, monthEnd(month)));
    }
  });

  it("stays within the row cap and keeps trial/churn amounts at zero", () => {
    expect(rows.length).toBeLessThanOrEqual(150_000);
    expect(rows.filter((e) => (e.type === "trial" || e.type === "churn") && e.amountCents !== 0)).toEqual([]);
    expect(rows.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date))).toBe(true);
  });
});
