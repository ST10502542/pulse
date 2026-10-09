import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { setWorkspaceTimezone } from "@/server/db/identity";
import { report } from "@/server/db/schema";
import { acquisitions, activeAt, changePct, churn, conversion, countryPerformance, mrrAt, revenue, topProducts } from "@/server/domain/metrics";
import { weekPeriod } from "@/server/domain/period";
import { AppError } from "@/server/errors";
import { ask } from "@/server/services/ask";
import { loadDemoData, loadLedger } from "@/server/services/data";
import { ensureLatestReport, generateReportNow, generateWeeklyReport, generateWeeklyReportOutcome, getReport, listReports } from "@/server/services/reports";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z"); // Friday; latest complete week = Sep 28 - Oct 4, 2026
const rows = (workspaceId: string) => db.select().from(report).where(eq(report.workspaceId, workspaceId)).all();

const small = [
  ev({ date: "2026-08-10", customerId: "A", type: "new", amountCents: 50_000, segment: "Enterprise", country: "DE", product: "Scale" }),
  ev({ date: "2026-09-02", customerId: "B", type: "new", amountCents: 20_000 }),
  ev({ date: "2026-09-10", customerId: "A", type: "renewal", amountCents: 50_000, segment: "Enterprise", country: "DE", product: "Scale" }),
  ev({ date: "2026-09-22", customerId: "C", type: "new", amountCents: 10_000, country: "GB", product: "Growth" }),
  ev({ date: "2026-09-23", customerId: "D", type: "trial" }),
  ev({ date: "2026-09-29", customerId: "E", type: "new", amountCents: 30_000, country: "GB", product: "Growth" }),
  ev({ date: "2026-09-30", customerId: "B", type: "churn" }),
  ev({ date: "2026-10-01", customerId: "F", type: "trial" }),
  ev({ date: "2026-10-02", customerId: "G", type: "trial" }),
  ev({ date: "2026-10-04", customerId: "H", type: "trial" }), // data reaches the Sunday, so Sep 28 - Oct 4 is fully covered (D7)
];

describe("report payload", () => {
  it("figures equal the metrics functions for the same ranges (AC-S10-4)", () => {
    const ctx = seedEvents(makeWorkspace(), small);
    const id = generateWeeklyReport(ctx, NOW, "keep")!;
    const { payload } = getReport(ctx, id);
    const l = loadLedger(ctx);
    const { cur, prev } = weekPeriod("2026-10-09");
    expect(payload.week).toMatchObject({ start: "2026-09-28", end: "2026-10-04", label: "Sep 28 to Oct 4, 2026" });
    expect(payload.prevWeek).toMatchObject({ start: "2026-09-21", end: "2026-09-27" });
    expect(payload.kpis.revenue).toEqual({ current: revenue(l, cur), previous: revenue(l, prev), change: changePct(revenue(l, cur), revenue(l, prev)) });
    expect(payload.kpis.revenue).toEqual({ current: 30_000, previous: 10_000, change: 200 });
    expect(payload.kpis.newCustomers).toMatchObject({ current: acquisitions(l, cur).total, previous: acquisitions(l, prev).total });
    expect(payload.kpis.churned).toMatchObject({ current: churn(l, cur).churned, previous: 0 });
    expect(payload.kpis.churned.change).toBeNull(); // previous 0 -> n/a
    expect(payload.kpis.trials).toMatchObject({ current: conversion(l, cur).trials, previous: 1 });
    expect(payload.kpis.trials.current).toBe(3);
    expect(payload.weekChosenByDataEnd).toBe(false);
    expect(payload.kpis.mrrEndCents).toBe(mrrAt(l, cur.end));
    expect(payload.kpis.customersEnd).toBe(activeAt(l, cur.end));
    expect(payload.topProducts.map((p) => [p.name, p.revenueCents])).toEqual(topProducts(l, cur, prev, 5).map((p) => [p.name, p.revenueCents]));
    expect(payload.topCountries.map((c) => [c.code, c.revenueCents])).toEqual(countryPerformance(l, cur, prev).map((c) => [c.code, c.revenueCents]));
    expect(payload.topCountries[0].name).toBe("United Kingdom");
    expect(payload.noActivity).toBe(false);
    expect(payload.timezone).toBe("UTC");
  });

  it("Month in review is the Ask Pulse revenue answer for the latest complete month, true on the planted demo", async () => {
    const ws = makeWorkspace();
    loadDemoData(ws.ctx, NOW);
    const ctx = { ...ws.ctx, dataVersion: 1 };
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    const answer = await ask(ctx, "Why did revenue decrease this month?", NOW);
    expect(payload.monthInReview).toEqual({ label: "September 2026", message: answer.message });
    expect(payload.monthInReview!.message).toBe(
      "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.",
    );
    expect(payload.forecast.ok).toBe(true);
  });

  it("Month in review is null (no invented sentence) when there is no history to compare", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-28", customerId: "E", type: "new", amountCents: 30_000 }), ev({ date: "2026-10-04", customerId: "E", type: "trial" })]);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(payload.monthInReview).toBeNull();
    expect(payload.forecast).toEqual({ ok: false, reason: "Forecast needs at least 6 months of data." });
  });

  it("a week with no events is still saved: noActivity, zeros, n/a (AC-S10-7)", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-01-05", customerId: "X", type: "new", amountCents: 9_900 }), ev({ date: "2026-09-30", customerId: "Y", type: "trial" })]); // Wed: the last full week, Sep 21-27, is quiet
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(payload.week.start).toBe("2026-09-21");
    expect(payload.weekChosenByDataEnd).toBe(true);
    expect(payload.noActivity).toBe(true);
    expect(payload.kpis.revenue).toEqual({ current: 0, previous: 0, change: null });
    expect(payload.topProducts).toEqual([]);
    expect(payload.topCountries).toEqual([]);
  });

  it("the week follows the workspace timezone", () => {
    const at = new Date("2026-10-04T20:00:00Z"); // still Sunday in UTC, already Monday Oct 5 in Sydney
    const utc = seedEvents(makeWorkspace({ tz: "UTC" }), small);
    const syd = seedEvents(makeWorkspace({ tz: "Australia/Sydney" }), small);
    expect(getReport(utc, generateWeeklyReport(utc, at, "keep")!).weekStart).toBe("2026-09-21");
    expect(getReport(syd, generateWeeklyReport(syd, at, "keep")!).weekStart).toBe("2026-09-28");
  });

  it("D7: the week ends on or before the last event date, never comparing a partial week with a full one", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-10", customerId: "A", type: "new" }), ev({ date: "2026-09-30", customerId: "B", type: "new" })]);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(payload.week.start).toBe("2026-09-21");
    expect(payload.weekChosenByDataEnd).toBe(true);
  });

  it("D7: data ending exactly on a Sunday counts that week", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-10", customerId: "A", type: "new" }), ev({ date: "2026-10-04", customerId: "B", type: "new" })]);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(payload.week.end).toBe("2026-10-04");
    expect(payload.weekChosenByDataEnd).toBe(false);
  });

  it("D7: less than one full covered week gives no report and a typed reason", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-29", customerId: "A", type: "new" }), ev({ date: "2026-10-06", customerId: "B", type: "new" })]);
    expect(generateWeeklyReportOutcome(ctx, NOW, "keep")).toEqual({ id: null, reason: "too_short" });
    expect(generateReportNow(ctx, NOW)).toEqual({ id: null, reason: "too_short" });
    expect(rows(ctx.workspaceId)).toHaveLength(0);
  });

  it("8-13 days of data: the partly covered previous week gives n/a changes, not a misleading %", () => {
    const data = [
      ev({ date: "2026-09-23", customerId: "C", type: "new", amountCents: 10_000, country: "GB", product: "Growth" }), // Wed: Sep 21-27 only partly covered
      ev({ date: "2026-09-29", customerId: "E", type: "new", amountCents: 30_000, country: "GB", product: "Growth" }),
      ev({ date: "2026-10-04", customerId: "H", type: "trial" }),
    ];
    const ctx = seedEvents(makeWorkspace(), data);
    const id = generateWeeklyReport(ctx, NOW, "keep")!;
    const { payload } = getReport(ctx, id);
    expect(payload.week.start).toBe("2026-09-28");
    expect(payload.kpis.revenue).toEqual({ current: 30_000, previous: 10_000, change: null }); // was +200%
    expect([payload.kpis.newCustomers.change, payload.kpis.trials.change, payload.kpis.churned.change]).toEqual([null, null, null]);
    expect(payload.topProducts.map((p) => p.changePct)).toEqual([null]);
    expect(payload.topCountries.map((c) => c.changePct)).toEqual([null]);
    expect(listReports(ctx).find((r) => r.id === id)!.revenueChange).toBeNull();
    // Data starting exactly on the previous Monday covers it fully, so the change is real.
    const full = seedEvents(makeWorkspace(), [ev({ date: "2026-09-21", customerId: "Z", type: "trial" }), ...data]);
    expect(getReport(full, generateWeeklyReport(full, NOW, "keep")!).payload.kpis.revenue.change).toBe(200);
  });

  it("D7: Generate now is refused on the demo workspace, lazy generation still works", () => {
    const ctx = { ...seedEvents(makeWorkspace(), small), isDemo: true };
    expect(() => generateReportNow(ctx, NOW)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(ensureLatestReport(ctx, NOW)).not.toBeNull();
  });
});

describe("generation is idempotent (AC-S10-3)", () => {
  it("3x keep + 2x replace, including in parallel, leaves exactly one row", async () => {
    const ctx = seedEvents(makeWorkspace(), small);
    const ids = [
      generateWeeklyReport(ctx, NOW, "keep"),
      generateWeeklyReport(ctx, NOW, "keep"),
      generateWeeklyReport(ctx, NOW, "keep"),
      generateWeeklyReport(ctx, NOW, "replace"),
      generateWeeklyReport(ctx, NOW, "replace"),
      ...(await Promise.all([
        Promise.resolve().then(() => generateWeeklyReport(ctx, NOW, "replace")),
        Promise.resolve().then(() => generateWeeklyReport(ctx, NOW, "keep")),
        Promise.resolve().then(() => generateWeeklyReport(ctx, NOW, "replace")),
      ])),
    ];
    expect(rows(ctx.workspaceId)).toHaveLength(1);
    expect(new Set(ids).size).toBe(1);
  });

  it("keep leaves the saved report untouched; replace refreshes it; ensureLatestReport is lazy and stable", () => {
    const ctx = seedEvents(makeWorkspace(), small);
    const id = ensureLatestReport(ctx, NOW)!;
    const first = getReport(ctx, id);
    expect(ensureLatestReport(ctx, new Date(NOW.getTime() + 60_000))).toBe(id);
    expect(getReport(ctx, id).generatedAt).toBe(first.generatedAt);
    const later = new Date(NOW.getTime() + 3_600_000);
    expect(generateWeeklyReport(ctx, later, "replace")).toBe(id);
    expect(getReport(ctx, id).generatedAt).toBe(later.getTime());
    expect(rows(ctx.workspaceId)).toHaveLength(1);
  });

  it("an empty workspace creates nothing (AC-S10-8)", () => {
    const ws = makeWorkspace();
    expect(generateWeeklyReport(ws.ctx, NOW, "keep")).toBeNull();
    expect(generateWeeklyReport(ws.ctx, NOW, "replace")).toBeNull();
    expect(generateWeeklyReportOutcome(ws.ctx, NOW, "keep")).toEqual({ id: null, reason: "no_data" });
    expect(rows(ws.ctx.workspaceId)).toHaveLength(0);
  });

  it("Generate now is rate limited", () => {
    const ctx = seedEvents(makeWorkspace(), small);
    for (let i = 0; i < 10; i++) generateReportNow(ctx, NOW);
    expect(() => generateReportNow(ctx, NOW)).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
    expect(rows(ctx.workspaceId)).toHaveLength(1);
  });
});

describe("archive and access", () => {
  it("lists newest first with the week range and headline revenue change (AC-S10-5)", () => {
    const ctx = seedEvents(makeWorkspace(), small);
    const a = generateWeeklyReport(ctx, new Date("2026-10-02T12:00:00Z"), "keep")!; // week Sep 21-27
    const b = generateWeeklyReport(ctx, NOW, "keep")!; // week Sep 28 - Oct 4
    const list = listReports(ctx);
    expect(list.map((r) => r.id)).toEqual([b, a]);
    expect(list[0]).toMatchObject({ weekStart: "2026-09-28", weekEnd: "2026-10-04", revenueChange: 200 });
    expect(list[1]).toMatchObject({ weekStart: "2026-09-21", weekEnd: "2026-09-27" });
    expect(typeof list[0].generatedAt).toBe("number");
  });

  it("another workspace's report id is NOT_FOUND, and lists never leak (AC-S1-9)", () => {
    const a = seedEvents(makeWorkspace(), small);
    const b = seedEvents(makeWorkspace(), small);
    const idA = generateWeeklyReport(a, NOW, "keep")!;
    generateWeeklyReport(b, NOW, "keep");
    let err: unknown;
    try {
      getReport(b, idA);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("NOT_FOUND");
    expect(() => getReport(b, "no-such-id")).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(listReports(b).map((r) => r.id)).not.toContain(idA);
    expect(listReports(a)).toHaveLength(1);
  });

  it("a timezone change leaves the stored payload untouched", () => {
    const ctx = seedEvents(makeWorkspace({ tz: "UTC" }), small);
    const id = generateWeeklyReport(ctx, NOW, "keep")!;
    const before = getReport(ctx, id);
    setWorkspaceTimezone(ctx.workspaceId, "Pacific/Auckland");
    expect(getReport(ctx, id)).toEqual(before);
    expect(before.payload.timezone).toBe("UTC");
  });
});
