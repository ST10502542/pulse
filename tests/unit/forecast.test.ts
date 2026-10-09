import { describe, expect, it } from "vitest";
import { addMonths } from "@/server/domain/dates";
import { forecastRevenue } from "@/server/domain/forecast";
import { mulberry32 } from "@/server/seed/data";

const series = (f: (t: number) => number, n: number) => Array.from({ length: n }, (_, t) => ({ month: addMonths("2025-01", t), cents: Math.round(f(t)) }));

describe("forecastRevenue", () => {
  it("linear series, n=12: exact line, sigma 0 (band collapses)", () => {
    const r = forecastRevenue(series((t) => 100 + 10 * t, 12));
    expect(r).toEqual({
      ok: true,
      points: [
        { month: "2026-01", cents: 220, lowCents: 220, highCents: 220 },
        { month: "2026-02", cents: 230, lowCents: 230, highCents: 230 },
        { month: "2026-03", cents: 240, lowCents: 240, highCents: 240 },
      ],
    });
  });

  it("n < 6 -> reason (AC-S8-3); n = 6 is enough", () => {
    expect(forecastRevenue(series((t) => t, 5))).toEqual({ ok: false, reason: "Forecast needs at least 6 months of data." });
    expect(forecastRevenue(series((t) => 1000 + t, 6)).ok).toBe(true);
  });

  it("seasonal + trend series (n=24) is forecast within 1% (Holt-Winters)", () => {
    const f = (t: number) => 1_000_000 + 5_000 * t + 100_000 * Math.sin((2 * Math.PI * t) / 12);
    const r = forecastRevenue(series(f, 24));
    expect(r.ok).toBe(true);
    if (r.ok) r.points.forEach((p, i) => expect(Math.abs(p.cents - f(24 + i)) / f(24 + i)).toBeLessThan(0.01));
  });

  it("negative trend clamps to 0 (AC-S8-4)", () => {
    const r = forecastRevenue(series((t) => 1000 - 100 * t, 10));
    expect(r.ok && r.points.map((p) => [p.cents, p.lowCents])).toEqual([[0, 0], [0, 0], [0, 0]]);
  });

  it("low <= point <= high on random series, for both models (AC-S8-5), and is deterministic (AC-S8-2)", () => {
    const rng = mulberry32(7);
    for (const n of [6, 11, 23, 24, 30, 40]) {
      const s = series(() => rng() * 1_000_000, n);
      const r = forecastRevenue(s);
      expect(forecastRevenue(s)).toEqual(r);
      expect(r.ok).toBe(true);
      if (r.ok) for (const p of r.points) expect(p.lowCents <= p.cents && p.cents <= p.highCents && p.lowCents >= 0).toBe(true);
    }
  });
});
