import { describe, expect, it } from "vitest";
import { buildTrendRows, monthLabel, monthTick } from "@/components/dashboard/chart-data";

const trend = [
  { month: "2026-11", revenueCents: 100 },
  { month: "2026-12", revenueCents: 120 },
];
const fc = {
  ok: true as const,
  points: [
    { month: "2027-01", cents: 130, lowCents: 110, highCents: 150 },
    { month: "2027-02", cents: 140, lowCents: 100, highCents: 180 },
  ],
};

describe("buildTrendRows", () => {
  it("appends forecast months and joins the dashed line to the last actual month", () => {
    const rows = buildTrendRows(trend, fc);
    expect(rows.map((r) => r.month)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(rows[1]).toMatchObject({ actual: 120, forecast: 120, band: [120, 120], isForecast: false });
    expect(rows[2]).toMatchObject({ actual: null, forecast: 130, band: [110, 150], isForecast: true });
  });

  it("draws no forecast when it is unavailable (AC-S8-3)", () => {
    const rows = buildTrendRows(trend, { ok: false, reason: "Forecast needs at least 6 months of data." });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.forecast === null && r.band === null && !r.isForecast)).toBe(true);
  });

  it("returns no rows for an empty trend", () => {
    expect(buildTrendRows([], fc)).toEqual([]);
  });
});

describe("month labels", () => {
  it("formats months and puts the year on the first tick and January", () => {
    expect(monthLabel("2026-09")).toBe("Sep 2026");
    expect(monthTick("2026-09", false)).toBe("Sep");
    expect(monthTick("2026-09", true)).toBe("Sep '26");
    expect(monthTick("2027-01", false)).toBe("Jan '27");
  });
});
