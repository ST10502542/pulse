// Types only: safe for the frontend to `import type`.
import type { PeriodKey } from "@/server/domain/period";

export type Intent =
  | { kind: "why_revenue"; dir: "down" | "up" | null }
  | { kind: "why_churn" }
  | { kind: "kpi"; metric: "revenue" | "mrr" | "customers" | "churn" | "conversion" | "acquisition" }
  | { kind: "top_products" }
  | { kind: "countries" }
  | { kind: "forecast" }
  | { kind: "help" };

export type PeriodSel = { kind: "key"; key: PeriodKey } | { kind: "month"; month: number; year?: number };

// Revenue explanations use label / effect / context (+ total on the last row); other answers use previous / current / change (+ contribution).
export type NumbersRow = {
  label: string;
  previous?: string;
  current?: string;
  change?: string;
  contribution?: string;
  effect?: string;
  context?: string;
  total?: boolean;
  href?: string;
};

export type AskAnswer = {
  kind: "answer" | "help" | "empty_workspace" | "no_data" | "insufficient_history" | "no_forecast";
  label: "Pulse analysis" | "Local AI";
  message: string;
  premiseCorrected?: boolean; // the question assumed the wrong direction and the answer says so
  period?: { label: string; prevLabel: string };
  numbers?: NumbersRow[]; // "Show the numbers" (AC-S4-5)
  suggestions?: string[];
};
