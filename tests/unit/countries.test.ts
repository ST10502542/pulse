import { describe, expect, it } from "vitest";
import world from "world-atlas/countries-110m.json";
import { COUNTRIES, COUNTRY_BY_ALPHA2, countryName, isAlpha2 } from "@/lib/countries";
import { generateDemoEvents } from "@/server/seed/generator";

describe("countries table (AC-S7-4)", () => {
  it("has 249 unique alpha2 and numeric codes", () => {
    expect(COUNTRIES).toHaveLength(249);
    expect(new Set(COUNTRIES.map((c) => c.alpha2)).size).toBe(249);
    expect(new Set(COUNTRIES.map((c) => c.numeric)).size).toBe(249);
    for (const c of COUNTRIES) {
      expect(c.alpha2).toMatch(/^[A-Z]{2}$/);
      expect(c.numeric).toMatch(/^\d{3}$/);
    }
  });

  it("agrees with the platform's ISO region data and the map's numeric ids", () => {
    const intl = new Intl.DisplayNames(["en"], { type: "region" });
    for (const c of COUNTRIES) expect(intl.of(c.alpha2), c.alpha2).not.toBe(c.alpha2);
    const numerics = new Set(COUNTRIES.map((c) => c.numeric));
    const ids = (world as unknown as { objects: { countries: { geometries: { id?: string }[] } } }).objects.countries.geometries.map((g) => g.id).filter((i): i is string => !!i);
    for (const id of ids) expect(numerics.has(id), `map id ${id}`).toBe(true);
  });

  it("every demo country maps; SG has no 110m shape but is listed", () => {
    const shapes = new Set((world as unknown as { objects: { countries: { geometries: { id?: string }[] } } }).objects.countries.geometries.map((g) => g.id));
    const codes = [...new Set(generateDemoEvents("2026-09").map((e) => e.country))];
    expect(codes).toHaveLength(12);
    for (const code of codes) expect(isAlpha2(code), code).toBe(true);
    expect(shapes.has(COUNTRY_BY_ALPHA2.get("SG")!.numeric)).toBe(false);
    expect(countryName("SG")).toBe("Singapore");
    expect(shapes.has(COUNTRY_BY_ALPHA2.get("US")!.numeric)).toBe(true);
  });

  it("unknown codes are shown as-is", () => {
    expect(isAlpha2("XX")).toBe(false);
    expect(countryName("XX")).toBe("XX");
  });
});
