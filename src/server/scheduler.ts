import cron from "node-cron";
import { listWorkspacesForReports } from "@/server/db/identity";
import { generateWeeklyReport } from "@/server/services/reports";

/** Creates any missing report for every workspace. Idempotent ("keep"), so overlapping runs or several processes cannot duplicate. */
// shortcut: synchronous across all workspaces (blocks the event loop per run), fine at portfolio scale; yield between workspaces if it grows.
export function runDueReports(now: Date) {
  for (const ws of listWorkspacesForReports()) {
    try {
      generateWeeklyReport(ws, now, "keep");
    } catch (e) {
      console.error("[reports] generation failed", e instanceof Error ? e.name : typeof e, ws.workspaceId); // never the message or payload
    }
  }
}

const KEY = Symbol.for("pulse.reportScheduler");

// shortcut: in-process cron; single instance only. Hourly so every timezone's Monday is caught; a missed Monday is covered by lazy-on-visit.
export function startReportScheduler() {
  const g = globalThis as Record<symbol, unknown>;
  if (g[KEY]) return; // one schedule per process, even with hot reload
  g[KEY] = cron.schedule("5 * * * *", () => runDueReports(new Date()));
}
