export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.REPORTS_CRON !== "off") {
    (await import("@/server/scheduler")).startReportScheduler();
  }
}
