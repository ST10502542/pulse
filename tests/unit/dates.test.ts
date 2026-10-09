import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dateIn,
  isValidTimeZone,
  latestCompleteMonth,
  latestCompleteWeek,
  monthEnd,
  monthKey,
  monthStart,
  todayIn,
  weekBounds,
} from "@/server/domain/dates";
import { monthPeriod, parsePeriodKey, resolvePeriod, weekPeriod } from "@/server/domain/period";

const NY = "America/New_York";

describe("dates", () => {
  it("todayIn / dateIn use the timezone's calendar day", () => {
    expect(todayIn("UTC", new Date("2026-06-16T03:59:00Z"))).toBe("2026-06-16");
    expect(dateIn(NY, Date.parse("2026-06-16T03:59:00Z"))).toBe("2026-06-15");
    expect(() => todayIn("Mars/Olympus")).toThrow();
  });

  it("weekBounds runs Monday to Sunday", () => {
    expect(weekBounds("2026-06-17")).toEqual({ start: "2026-06-15", end: "2026-06-21" });
    expect(weekBounds("2026-06-15").start).toBe("2026-06-15");
    expect(weekBounds("2026-06-21")).toEqual({ start: "2026-06-15", end: "2026-06-21" });
  });

  it("addDays crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("monthStart / monthEnd, including February in leap and non-leap years", () => {
    expect(monthStart("2026-09")).toBe("2026-09-01");
    expect(monthEnd("2026-09")).toBe("2026-09-30");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(monthEnd("2027-02")).toBe("2027-02-28");
    expect(monthEnd("2026-12")).toBe("2026-12-31");
  });

  it("addMonths crosses years in both directions", () => {
    expect(addMonths("2026-11", 3)).toBe("2027-02");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-09", -23)).toBe("2024-10");
  });

  it("latestCompleteMonth / latestCompleteWeek", () => {
    expect(latestCompleteMonth("2026-10-09")).toBe("2026-09");
    expect(latestCompleteMonth("2026-01-01")).toBe("2025-12");
    expect(latestCompleteWeek("2026-10-09")).toEqual({ start: "2026-09-28", end: "2026-10-04" }); // Fri -> previous Mon-Sun
    expect(latestCompleteWeek("2026-10-05")).toEqual({ start: "2026-09-28", end: "2026-10-04" }); // Monday
    expect(latestCompleteWeek("2026-10-04")).toEqual({ start: "2026-09-21", end: "2026-09-27" }); // Sunday
  });

  it("monthKey and isValidTimeZone", () => {
    expect(monthKey("2026-06-15")).toBe("2026-06");
    expect(isValidTimeZone(NY)).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });
});

describe("period", () => {
  it("1 month: label and the month before", () => {
    const p = resolvePeriod("1m", "2026-10-09");
    expect(p).toMatchObject({ label: "September 2026", prevLabel: "August 2026", months: ["2026-09"] });
    expect(p.cur).toEqual({ start: "2026-09-01", end: "2026-09-30" });
    expect(p.prev).toEqual({ start: "2026-08-01", end: "2026-08-31" });
  });

  it("3 and 12 months; labels carry both years across a year boundary", () => {
    const q = resolvePeriod("3m", "2026-10-09");
    expect(q.label).toBe("Jul to Sep 2026");
    expect(q.prevLabel).toBe("Apr to Jun 2026");
    expect(q.cur).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(resolvePeriod("12m", "2026-10-09").label).toBe("Oct 2025 to Sep 2026");
    expect(resolvePeriod("3m", "2026-02-10").label).toBe("Nov 2025 to Jan 2026");
  });

  it("monthPeriod and weekPeriod", () => {
    expect(monthPeriod("2026-03")).toMatchObject({ key: "month", label: "March 2026", prevLabel: "February 2026" });
    const w = weekPeriod("2026-10-09");
    expect(w.label).toBe("Sep 28 to Oct 4, 2026");
    expect(w.prev).toEqual({ start: "2026-09-21", end: "2026-09-27" });
  });

  it("parsePeriodKey drops anything invalid to 1m", () => {
    expect(parsePeriodKey("12m")).toBe("12m");
    for (const bad of ["", "6m", undefined, null, 3, "toString", "__proto__"]) expect(parsePeriodKey(bad)).toBe("1m");
  });
});
