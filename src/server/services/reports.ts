import { desc, eq, sql } from "drizzle-orm";
import { report } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { addDays, todayIn } from "@/server/domain/dates";
import { resolvePeriod, weekPeriod } from "@/server/domain/period";
import { buildReportPayload } from "@/server/domain/report-payload";
import { AppError } from "@/server/errors";
import { execute } from "@/server/insights/answer";
import { rateLimit } from "@/server/rate-limit";
import { loadLedger } from "./data";
import type { Ctx } from "@/server/context";

type Ws = { workspaceId: string; timezone: string; dataVersion: number };
/** `reason` is what the UI shows when there is no report: no events at all, or less than one full Monday-Sunday week of data. */
export type ReportOutcome = { id: string } | { id: null; reason: "no_data" | "too_short" };

/**
 * D7: the report covers the latest complete ISO week (workspace tz) ending on or before min(yesterday, last event date), so a partly covered
 * week is never compared with a full one. Data ending on a Sunday counts that week; a quiet week inside the data still gets a report.
 * "keep" leaves an existing report untouched; "replace" refreshes it. Race-safe: the unique (workspace, week) index plus upsert (AC-S10-3).
 */
export function generateWeeklyReportOutcome(ws: Ws, now: Date, mode: "replace" | "keep"): ReportOutcome {
  const t = tenant(ws);
  const today = todayIn(ws.timezone, now);
  const ledger = loadLedger(ws); // cached per dataVersion, so the "keep" fast path stays cheap
  if (ledger.lastDate === null) return { id: null, reason: "no_data" };
  const weekRef = addDays(ledger.lastDate < addDays(today, -1) ? ledger.lastDate : addDays(today, -1), 1);
  const w = weekPeriod(weekRef);
  const weekStart = w.cur.start;
  if (ledger.firstDate !== null && weekStart < ledger.firstDate) return { id: null, reason: "too_short" };
  const byWeek = () => t.select({ id: report.id }, report, eq(report.weekStart, weekStart)).get();

  if (mode === "keep") {
    const existing = byWeek();
    if (existing) return { id: existing.id };
  }
  const month = resolvePeriod("1m", today);
  const why = execute({ intent: { kind: "why_revenue", dir: null }, period: { kind: "key", key: "1m" } }, ledger, today);
  const monthInReview = why.kind === "answer" ? { label: month.label, message: why.message } : null;
  const payload = buildReportPayload(ledger, today, ws.timezone, weekRef, monthInReview);
  t.upsert(
    report,
    { weekStart, weekEnd: payload.week.end, generatedAt: now, payload },
    [report.workspaceId, report.weekStart],
    mode === "replace" ? { payload, generatedAt: now, weekEnd: payload.week.end } : null,
  );
  return { id: byWeek()!.id };
}

export const generateWeeklyReport = (ws: Ws, now: Date, mode: "replace" | "keep") => generateWeeklyReportOutcome(ws, now, mode).id;

/** Lazy generation when the Reports page is opened and the latest week has none (AC-S10-2). */
export const ensureLatestReportOutcome = (ctx: Ctx, now: Date) => generateWeeklyReportOutcome(ctx, now, "keep");
export const ensureLatestReport = (ctx: Ctx, now: Date) => ensureLatestReportOutcome(ctx, now).id;

/** "Generate now": refreshes the latest report. Refused on the shared demo (one visitor could exhaust the limit for everyone). Rate limited. */
export function generateReportNow(ctx: Ctx, now: Date): ReportOutcome {
  if (ctx.isDemo) throw new AppError("FORBIDDEN", "Generate now is turned off on the shared demo");
  rateLimit(`report-now:${ctx.workspaceId}`, 10, 15 * 60_000);
  return generateWeeklyReportOutcome(ctx, now, "replace");
}

export function listReports(ctx: Ctx) {
  return tenant(ctx)
    .select(
      {
        id: report.id,
        weekStart: report.weekStart,
        weekEnd: report.weekEnd,
        generatedAt: report.generatedAt,
        revenueChange: sql<number | null>`json_extract(${report.payload}, '$.kpis.revenue.change')`,
      },
      report,
    )
    .orderBy(desc(report.weekStart))
    .all()
    .map((r) => ({ id: r.id, weekStart: r.weekStart, weekEnd: r.weekEnd, generatedAt: r.generatedAt.getTime(), revenueChange: r.revenueChange }));
}

/** A report in another workspace (or a made-up id) throws NOT_FOUND; the page maps it to notFound() (AC-S1-9). */
export function getReport(ctx: Ctx, id: string) {
  const r = tenant(ctx).get(report, id);
  return { id: r.id, weekStart: r.weekStart, weekEnd: r.weekEnd, generatedAt: r.generatedAt.getTime(), payload: r.payload };
}
