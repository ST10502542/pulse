import { describe, expect, it } from "vitest";
import { parse } from "@/server/insights/parse";
import { SUGGESTED_PROMPTS } from "@/server/insights/prompts";

const intent = (q: string) => parse(q).intent;
const period = (q: string) => parse(q).period;

describe("parse intents (AC-S4-6)", () => {
  it("why revenue, with direction", () => {
    expect(intent("Why did revenue decrease this month?")).toEqual({ kind: "why_revenue", dir: "down" });
    expect(intent("Why did revenue go up?")).toEqual({ kind: "why_revenue", dir: "up" });
    expect(intent("Explain the revenue change")).toEqual({ kind: "why_revenue", dir: null });
    expect(intent("why did sales fall and rise")).toEqual({ kind: "why_revenue", dir: null });
  });
  it("why churn", () => {
    expect(intent("Why did churn change last month?")).toEqual({ kind: "why_churn" });
    expect(intent("what caused the cancellations")).toEqual({ kind: "why_churn" });
  });
  it("kpi values", () => {
    expect(intent("What is MRR this month?")).toEqual({ kind: "kpi", metric: "mrr" });
    expect(intent("what is our recurring revenue")).toEqual({ kind: "kpi", metric: "mrr" });
    expect(intent("churn rate")).toEqual({ kind: "kpi", metric: "churn" });
    expect(intent("How is conversion?")).toEqual({ kind: "kpi", metric: "conversion" });
    expect(intent("how many new customers")).toEqual({ kind: "kpi", metric: "acquisition" });
    expect(intent("how many customers do we have")).toEqual({ kind: "kpi", metric: "customers" });
    expect(intent("total revenue")).toEqual({ kind: "kpi", metric: "revenue" });
  });
  it("products, countries, forecast", () => {
    expect(intent("What are the top products in the last 3 months?")).toEqual({ kind: "top_products" });
    expect(intent("Which countries performed best and worst last month?")).toEqual({ kind: "countries" });
    expect(intent("What is the revenue forecast?")).toEqual({ kind: "forecast" });
    expect(intent("predict next month")).toEqual({ kind: "forecast" });
  });
  it("unknown -> help, never a guess (AC-S4-8)", () => {
    for (const q of ["", "   ", "hello there", "what is the weather", "!!!???"]) expect(intent(q)).toEqual({ kind: "help" });
  });
  it("every suggested prompt parses to a real intent", () => {
    for (const q of SUGGESTED_PROMPTS) expect(intent(q).kind).not.toBe("help");
  });
});

describe("parse periods", () => {
  it("keys", () => {
    expect(period("revenue last 12 months")).toEqual({ kind: "key", key: "12m" });
    expect(period("revenue in the past 12 months")).toEqual({ kind: "key", key: "12m" });
    expect(period("revenue last year")).toEqual({ kind: "key", key: "12m" });
    expect(period("revenue last 3 months")).toEqual({ kind: "key", key: "3m" });
    expect(period("revenue last quarter")).toEqual({ kind: "key", key: "3m" });
    for (const q of ["revenue this month", "revenue last month", "revenue recently", "revenue"]) expect(period(q)).toEqual({ kind: "key", key: "1m" });
  });
  it("named month, optional year", () => {
    expect(period("revenue in March")).toEqual({ kind: "month", month: 3, year: undefined });
    expect(period("revenue in March 2026")).toEqual({ kind: "month", month: 3, year: 2026 });
    expect(period("What was churn in december?")).toEqual({ kind: "month", month: 12, year: undefined });
  });
  it('"may" is a month only after in/during/for', () => {
    expect(period("revenue in May")).toMatchObject({ kind: "month", month: 5 });
    expect(period("revenue during may 2025")).toEqual({ kind: "month", month: 5, year: 2025 });
    expect(period("revenue for may")).toMatchObject({ kind: "month", month: 5 });
    expect(period("may I see revenue")).toEqual({ kind: "key", key: "1m" });
    expect(period("what may happen to revenue")).toEqual({ kind: "key", key: "1m" });
  });
  it("a year-looking token that is not a year is ignored", () => {
    expect(period("revenue in march 1999")).toEqual({ kind: "month", month: 3, year: undefined });
  });
});
