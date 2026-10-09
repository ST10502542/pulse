// Drill-down URL params. Client-safe: literal unions are duplicated here instead of importing from src/server.
export const METRICS = ["revenue", "mrr", "customers", "churn", "acquisition"] as const;
export const DIMS = ["segment", "product", "country", "month"] as const;
const PERIOD_KEYS = ["1m", "3m", "12m"] as const;
const SEGMENT_NAMES = ["SMB", "Mid-Market", "Enterprise"] as const;

export type ReportParams = {
  metric: (typeof METRICS)[number];
  dim: (typeof DIMS)[number];
  period: (typeof PERIOD_KEYS)[number];
  segment?: (typeof SEGMENT_NAMES)[number];
  product?: string;
  country?: string;
  view: "breakdown" | "customers";
  sort?: string;
  dir: "asc" | "desc";
  page: number;
};

type Sp = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = <T extends string>(list: readonly T[], v: string | undefined): T | undefined => list.find((x) => x === v);
const isUpperAlpha2 = (s: string) => s.length === 2 && [...s].every((c) => c >= "A" && c <= "Z");

/** Invalid or unknown values silently fall back to defaults (AC-S9-8). */
export function parseReportParams(sp: Sp): ReportParams {
  const country = first(sp.country)?.toUpperCase();
  const product = first(sp.product)?.trim();
  const sort = first(sp.sort);
  const page = Number(first(sp.page));
  return {
    metric: pick(METRICS, first(sp.metric)) ?? "revenue",
    dim: pick(DIMS, first(sp.dim)) ?? "segment",
    period: pick(PERIOD_KEYS, first(sp.period)) ?? "1m",
    segment: pick(SEGMENT_NAMES, first(sp.segment)),
    product: product && product.length <= 80 ? product : undefined,
    country: country && isUpperAlpha2(country) ? country : undefined,
    view: first(sp.view) === "customers" ? "customers" : "breakdown",
    sort: sort && sort.length <= 32 ? sort : undefined,
    dir: first(sp.dir) === "asc" ? "asc" : "desc",
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 100_000) : 1,
  };
}

const DEFAULTS: ReportParams = { metric: "revenue", dim: "segment", period: "1m", view: "breakdown", dir: "desc", page: 1 };

/** "/reports?..." with defaults omitted. */
export function reportHref(p: Partial<ReportParams>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === "" || v === DEFAULTS[k as keyof ReportParams]) continue;
    q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `/reports?${s}` : "/reports";
}
