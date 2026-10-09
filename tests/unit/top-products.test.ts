import { describe, expect, it } from "vitest";
import { buildLedger, topProducts } from "@/server/domain/metrics";
import { ev } from "../helpers";

const cur = { start: "2026-09-01", end: "2026-09-30" };
const prev = { start: "2026-08-01", end: "2026-08-31" };
const row = (product: string, cents: number, date = "2026-09-10", customerId = `c-${product}-${date}`) =>
  ev({ date, customerId, type: "renewal", product, amountCents: cents });

describe("topProducts", () => {
  it("sorts by revenue desc then name asc (ties), excludes zero revenue (AC-S6-4)", () => {
    const l = buildLedger([row("B", 500), row("A", 500), row("C", 900), row("Z", 0), row("Gone", 700, "2026-08-10")]);
    expect(topProducts(l, cur, prev).map((p) => p.name)).toEqual(["C", "A", "B"]);
  });

  it("top 5 plus Other summing the rest; shares total ~100 (AC-S6-1/2)", () => {
    const names = ["P1", "P2", "P3", "P4", "P5", "P6", "P7"];
    const l = buildLedger(names.map((n, i) => row(n, 1000 - i * 100)));
    const rows = topProducts(l, cur, prev);
    expect(rows.map((r) => r.name)).toEqual(["P1", "P2", "P3", "P4", "P5", "Other"]);
    expect(rows[5].revenueCents).toBe(500 + 400);
    expect(rows.map((r) => r.isOther)).toEqual([false, false, false, false, false, true]);
    expect(rows.reduce((s, r) => s + r.sharePct, 0)).toBeCloseTo(100, 9);
  });

  it("no Other row when 5 or fewer products; change vs previous period, null when previous is 0", () => {
    const l = buildLedger([row("A", 1100), row("A", 1000, "2026-08-10", "x"), row("B", 50)]);
    const rows = topProducts(l, cur, prev);
    expect(rows.map((r) => r.name)).toEqual(["A", "B"]);
    expect(rows[0].changePct).toBeCloseTo(10, 9);
    expect(rows[1].changePct).toBeNull();
  });
});
