// SLICE-2 round 3 (QA): the metrics/ledger caches must never serve one ledger's numbers for another.
import { describe, expect, it } from "vitest";
import { activeAt, buildLedger, churn, mrrAt } from "@/server/domain/metrics";
import { getDashboard } from "@/server/services/dashboard";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z");
const rowsFor = (n: number, amount: number) =>
  Array.from({ length: n }, (_, i) => ev({ date: "2026-03-05", customerId: `c${i}`, type: "new", amountCents: amount }));

describe("metrics caches are per ledger / workspace / data version", () => {
  it("two ledgers queried at the same date never share a snapshot", () => {
    const a = buildLedger(rowsFor(2, 10_000));
    const b = buildLedger(rowsFor(5, 30_000));
    expect([mrrAt(a, "2026-09-30"), activeAt(a, "2026-09-30")]).toEqual([20_000, 2]);
    expect([mrrAt(b, "2026-09-30"), activeAt(b, "2026-09-30")]).toEqual([150_000, 5]);
    expect([mrrAt(a, "2026-09-30"), activeAt(a, "2026-09-30")]).toEqual([20_000, 2]); // warm re-read of A after B
  });

  it("same ledger, different dates and ranges give distinct results", () => {
    const l = buildLedger([...rowsFor(4, 10_000), ev({ date: "2026-06-10", customerId: "c0", type: "churn" })]);
    expect(activeAt(l, "2026-06-09")).toBe(4);
    expect(activeAt(l, "2026-06-10")).toBe(3);
    expect(churn(l, { start: "2026-06-01", end: "2026-06-30" }).churned).toBe(1);
    expect(churn(l, { start: "2026-07-01", end: "2026-07-31" }).churned).toBe(0);
    expect(churn(l, { start: "2026-06-01", end: "2026-06-30" }).churned).toBe(1); // warm
  });

  it("snapshot cache stays correct after it fills and is cleared (bounded memory)", () => {
    const l = buildLedger(rowsFor(3, 10_000));
    for (let i = 0; i < 600; i++) activeAt(l, `2027-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + Math.floor(i / 12) % 28).padStart(2, "0")}T${i}`);
    expect([mrrAt(l, "2026-09-30"), activeAt(l, "2026-03-04"), activeAt(l, "2026-03-05")]).toEqual([30_000, 0, 3]);
  });

  it("dashboards of two workspaces with the same data version differ; a data replacement is picked up", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const ca = seedEvents(a, rowsFor(2, 10_000));
    const cb = seedEvents(b, rowsFor(5, 30_000));
    expect(ca.dataVersion).toBe(cb.dataVersion); // same version number, different workspaces
    const rev = (c: typeof ca) => getDashboard(c, "12m", NOW).kpis[1].current;
    expect(rev(ca)).toBe(20_000);
    expect(rev(cb)).toBe(150_000);
    expect(rev(ca)).toBe(20_000); // warm A after B
    const ca2 = seedEvents({ ctx: ca }, rowsFor(3, 50_000)); // replace -> version bump
    expect(ca2.dataVersion).toBeGreaterThan(ca.dataVersion);
    expect(rev(ca2)).toBe(150_000);
    expect(rev(cb)).toBe(150_000);
    expect(getDashboard(ca2, "12m", NOW).kpis[2].current).toBe(3);
  });
});
