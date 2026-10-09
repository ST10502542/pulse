import { describe, expect, it } from "vitest";
import { parseReportParams, reportHref } from "@/lib/report-params";

describe("report params", () => {
  it("defaults and round trip", () => {
    const d = parseReportParams({});
    expect(d).toMatchObject({ metric: "revenue", dim: "segment", period: "1m", view: "breakdown", dir: "desc", page: 1 });
    expect(reportHref({})).toBe("/reports");
    expect(reportHref(d)).toBe("/reports");
    const p = { metric: "churn", dim: "product", period: "3m", segment: "Enterprise", country: "US", page: 2 } as const;
    const url = new URL(reportHref(p), "http://x");
    expect(parseReportParams(Object.fromEntries(url.searchParams))).toMatchObject(p);
  });
  it("junk values are dropped (AC-S9-8)", () => {
    const p = parseReportParams({ metric: "bogus", dim: ["country", "x"], period: "9m", segment: "Huge", country: "usa", product: "x".repeat(81), page: "-3", view: "nope", dir: "sideways" });
    expect(p).toMatchObject({ metric: "revenue", dim: "country", period: "1m", view: "breakdown", dir: "desc", page: 1 });
    expect(p.segment).toBeUndefined();
    expect(p.country).toBeUndefined();
    expect(p.product).toBeUndefined();
    expect(parseReportParams({ country: "de" }).country).toBe("DE");
  });
  it("encodes product names", () => {
    expect(reportHref({ metric: "revenue", dim: "country", product: "Growth, \"Pro\"" })).toBe("/reports?dim=country&product=Growth%2C+%22Pro%22");
  });
});
