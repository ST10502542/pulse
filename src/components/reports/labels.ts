import { fmtPct, formatMoney } from "@/lib/format";
import { reportHref, type ReportParams } from "@/lib/report-params";
import type { Breakdown } from "@/server/services/breakdown";

export const METRIC_LABEL: Record<ReportParams["metric"], string> = {
  revenue: "Revenue",
  mrr: "MRR",
  customers: "Customers",
  churn: "Churn",
  acquisition: "Acquisition",
};
export const DIM_LABEL: Record<ReportParams["dim"], string> = { segment: "Segment", product: "Product", country: "Country", month: "Month" };
export const PERIOD_LABEL: Record<ReportParams["period"], string> = { "1m": "Last month", "3m": "Last 3 months", "12m": "Last 12 months" };
/** Churn is the only metric where up is bad. */
export const goodWhenUp = (m: ReportParams["metric"]) => m !== "churn";

export const fmtValue = (unit: Breakdown["unit"], v: number) => (unit === "money" ? formatMoney(v) : Math.round(v).toLocaleString("en-US"));
export const fmtRate = (v: number | null) => (v === null ? "n/a" : fmtPct(v));

/** The same view with `patch` applied; sort and page reset because they rarely survive a change of view. */
export const hrefWith = (p: ReportParams, patch: Partial<ReportParams>) => reportHref({ ...p, sort: undefined, dir: "desc", page: 1, ...patch });

/** Month-end snapshots (mrr, customers) are not additive across months: the last row is the headline, not the sum. */
export const isSnapshotByMonth = (b: Pick<Breakdown, "dim" | "metric">) => b.dim === "month" && (b.metric === "mrr" || b.metric === "customers");
