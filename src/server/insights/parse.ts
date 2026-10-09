// Phrase matching on a normalised string. The ONLY regex on user text is the single-char-class normaliser (linear);
// everything else is includes()/split(), so no input can cause backtracking (AC-S4-11).
import type { Intent, PeriodSel } from "./types";

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const normalize = (q: string) => q.toLowerCase().replace(/[^a-z0-9]/g, " ").split(" ").filter(Boolean).join(" ");
const hasAny = (s: string, phrases: string[]) => phrases.some((p) => s.includes(` ${p} `));
const isYear = (t: string | undefined) => t !== undefined && t.length === 4 && [...t].every((c) => c >= "0" && c <= "9") && Number(t) >= 2000 && Number(t) <= 2100;

function parsePeriod(s: string, tokens: string[]): PeriodSel {
  if (hasAny(s, ["last 12 months", "past 12 months", "last year", "12 months"])) return { kind: "key", key: "12m" };
  if (hasAny(s, ["last 3 months", "past 3 months", "last quarter", "3 months"])) return { kind: "key", key: "3m" };
  for (let i = 0; i < tokens.length; i++) {
    const m = MONTH_NAMES.indexOf(tokens[i]);
    if (m < 0) continue;
    if (m === 4 && !["in", "during", "for"].includes(tokens[i - 1] ?? "")) continue; // "may" is also a verb
    return { kind: "month", month: m + 1, ...(isYear(tokens[i + 1]) && { year: Number(tokens[i + 1]) }) };
  }
  return { kind: "key", key: "1m" };
}

const WHY = ["why", "explain", "reason", "cause", "caused", "drove", "driving", "behind"];
const DOWN = ["decrease", "decreased", "drop", "dropped", "fall", "fell", "down", "decline", "declined", "lower"];
const UP = ["increase", "increased", "grow", "grew", "rise", "rose", "up", "higher"];
const CHURN = ["churn", "churned", "cancellations", "cancelled"];

function parseIntent(s: string): Intent {
  if (hasAny(s, ["forecast", "predict", "projection", "outlook", "next month", "next 3 months"])) return { kind: "forecast" };
  if (hasAny(s, ["country", "countries", "region", "regions", "geo", "geographic", "market", "markets"])) return { kind: "countries" };
  if (hasAny(s, ["product", "products"])) return { kind: "top_products" };
  if (hasAny(s, WHY)) {
    if (hasAny(s, CHURN)) return { kind: "why_churn" };
    const down = hasAny(s, DOWN);
    const up = hasAny(s, UP);
    return { kind: "why_revenue", dir: down === up ? null : down ? "down" : "up" };
  }
  if (hasAny(s, ["mrr", "recurring"])) return { kind: "kpi", metric: "mrr" };
  if (hasAny(s, CHURN)) return { kind: "kpi", metric: "churn" };
  if (hasAny(s, ["conversion", "convert"])) return { kind: "kpi", metric: "conversion" };
  if (hasAny(s, ["acquisition", "acquisitions", "new customers", "signups"])) return { kind: "kpi", metric: "acquisition" };
  if (hasAny(s, ["customers", "customer", "clients"])) return { kind: "kpi", metric: "customers" };
  if (hasAny(s, ["revenue", "sales", "income"])) return { kind: "kpi", metric: "revenue" };
  return { kind: "help" };
}

export function parse(question: string): { intent: Intent; period: PeriodSel } {
  const text = normalize(question);
  const s = ` ${text} `;
  return { intent: parseIntent(s), period: parsePeriod(s, text.split(" ")) };
}
