import { describe, expect, it } from "vitest";
import { parseEventsCsv } from "@/server/domain/csv";
import { sampleCsv } from "@/server/domain/sample-csv";

describe("sampleCsv", () => {
  it.each([
    ["2026-10-09T12:00:00Z", "2026-09", "2026-02"],
    ["2027-01-01T00:00:00Z", "2026-12", "2026-05"],
    ["2026-03-31T23:59:59Z", "2026-02", "2025-07"],
  ])("now=%s: imports cleanly, newest month %s, oldest %s", (now, newest, oldest) => {
    const r = parseEventsCsv(sampleCsv(new Date(now)));
    if (!r.ok) throw new Error(r.message);
    const months = r.rows.map((x) => x.date.slice(0, 7)).sort();
    expect(months.at(-1)).toBe(newest);
    expect(months[0]).toBe(oldest);
    expect(new Set(months).size).toBeGreaterThanOrEqual(6);
    expect(r.rows.some((x) => x.billing === "annual")).toBe(true);
  });
});
