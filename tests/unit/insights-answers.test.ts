import { describe, expect, it, vi } from "vitest";
import { figureMoney, fmtNum1, fmtPct, fmtPts } from "@/lib/format";
import { acquisitions, activeAt, avgMonthlyChurn, buildLedger, changePct, conversion, mrrAt, revenue } from "@/server/domain/metrics";
import { resolvePeriod } from "@/server/domain/period";
import { execute } from "@/server/insights/answer";
import { numbersIn } from "@/server/insights/guard";
import { parse } from "@/server/insights/parse";
import { SUGGESTED_PROMPTS } from "@/server/insights/prompts";
import { generateDemoEvents } from "@/server/seed/generator";
import { getDashboard } from "@/server/services/dashboard";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const TODAY = "2026-10-09";
const NOW = new Date("2026-10-09T12:00:00Z");
const ask = (q: string, l: ReturnType<typeof buildLedger>, today = TODAY) => execute(parse(q), l, today);
const demo = buildLedger(generateDemoEvents("2026-09"));
const HEADLINE = "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.";

describe("planted headline (AC-S4-2)", () => {
  it.each([
    ["2026-09", "2026-10-09"],
    ["2027-01", "2027-02-15"],
    ["2028-02", "2028-03-01"],
  ])("anchor %s", (anchor, today) => {
    const l = buildLedger(generateDemoEvents(anchor));
    const a = ask("Why did revenue decrease this month?", l, today);
    expect(a.kind).toBe("answer");
    expect(a.message).toBe(HEADLINE);
    expect(a.label).toBe("Pulse analysis");
  });

  it("Show the numbers: one row per bridge line, Effect in the sentence's direction, context rates, exact total (AC-S4-5, D6.1/D6.6)", () => {
    const a = ask("Why did revenue decrease this month?", demo);
    const rows = a.numbers!;
    const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
    const ent = rows.find((r) => r.label === "New customers: Enterprise")!;
    expect(ent.context).toMatch(/^Enterprise acquisitions 47 → 39, -17%; new revenue last period \$/);
    expect(ent.effect).toMatch(/^\+\$/); // new customers can only add revenue; the sentence does not claim they caused the decrease
    expect(ent.href).toBe("/reports?metric=acquisition&dim=product&segment=Enterprise");
    const churn = rows.find((r) => r.label === "Churned customers")!;
    expect(churn.context).toBe("Churn 3.1% → 4.8%");
    expect(churn.effect).toMatch(/^-\$/);
    expect(churn.href).toBe("/reports?metric=churn");
    // churn is the largest negative line (D6.5)
    expect(Math.min(...rows.filter((r) => !r.total).map((r) => cents(r.effect!)))).toBe(cents(churn.effect!));
    const total = rows.at(-1)!;
    expect(total).toMatchObject({ label: "Total change", total: true });
    expect(total.context).toContain("(-8.4%)");
    expect(rows.slice(0, -1).reduce((n, r) => n + cents(r.effect!), 0)).toBe(cents(total.effect!));
  });

  it("names churn and the segment whose acquisition fell; a rate with no comparable base is not cited", () => {
    // Q (Jul): 20 SMB customers join. P (Aug): 10 renew, 10 churn, 5 join.
    const rows = [];
    for (let i = 0; i < 20; i++) rows.push(ev({ date: "2026-07-10", customerId: `S${i}`, type: "new", amountCents: 10_000 }));
    for (let i = 0; i < 10; i++) rows.push(ev({ date: "2026-08-10", customerId: `S${i}`, type: "renewal", amountCents: 10_000 }));
    for (let i = 10; i < 20; i++) rows.push(ev({ date: "2026-08-10", customerId: `S${i}`, type: "churn" }));
    for (let i = 0; i < 5; i++) rows.push(ev({ date: "2026-08-12", customerId: `N${i}`, type: "new", amountCents: 10_000 }));
    const a = ask("Why did revenue decrease this month?", buildLedger(rows), "2026-09-09");
    expect(a.message).toBe("Revenue decreased 25% as churn losses outweighed new-customer revenue: SMB customer acquisition fell 75%.");
    expect(a.premiseCorrected).toBe(false);
  });
});

describe("direction honesty, flat, no driver (AC-S4-7)", () => {
  const rising = buildLedger([
    ev({ date: "2026-07-10", customerId: "A", type: "renewal", amountCents: 10_000, segment: "Enterprise" }),
    ev({ date: "2026-08-10", customerId: "A", type: "renewal", amountCents: 10_000, segment: "Enterprise" }),
    ev({ date: "2026-08-12", customerId: "B", type: "new", amountCents: 10_000, segment: "Enterprise" }),
  ]);
  it("corrects a wrong premise and says so structurally", () => {
    const a = ask("Why did revenue decrease this month?", rising, "2026-09-09");
    expect(a.message).toBe("Revenue actually increased 100%, primarily because of new enterprise customer revenue ($100).");
    expect(a.premiseCorrected).toBe(true);
    const ok = ask("Why did revenue increase this month?", rising, "2026-09-09");
    expect(ok.message.startsWith("Revenue increased 100%")).toBe(true);
    expect(ok.premiseCorrected).toBe(false);
    expect(ask("Why did revenue change this month?", rising, "2026-09-09").message.startsWith("Revenue increased")).toBe(true);
  });
  it("flat revenue", () => {
    const l = buildLedger([
      ev({ date: "2026-06-10", customerId: "A", type: "new" }),
      ev({ date: "2026-07-10", customerId: "A", type: "renewal" }),
      ev({ date: "2026-08-10", customerId: "A", type: "renewal" }),
    ]);
    expect(ask("why did revenue change", l, "2026-09-09").message).toBe("Revenue was flat (0% change).");
  });
  it("no revenue last period", () => {
    const l = buildLedger([ev({ date: "2026-06-01", customerId: "Z", type: "trial" }), ev({ date: "2026-08-10", customerId: "A", type: "new", amountCents: 120_000 })]);
    expect(ask("why did revenue increase", l, "2026-09-09").message).toBe("Revenue was $1.2K in August 2026, with no revenue in July 2026 to compare.");
  });
});

describe("edge states (AC-S4-9, AC-S4-10)", () => {
  it("empty workspace", () => {
    const a = ask("Why did revenue decrease?", buildLedger([]));
    expect(a).toMatchObject({ kind: "empty_workspace", message: "Load demo data or import a CSV to start asking questions." });
    expect(ask("what is the forecast", buildLedger([])).kind).toBe("empty_workspace");
  });
  it("no data in the period", () => {
    const l = buildLedger([ev({ date: "2026-05-10", customerId: "A", type: "new" })]);
    expect(ask("revenue this month", l, "2026-09-09")).toMatchObject({ kind: "no_data", message: "There's no data for August 2026." });
  });
  it("a month later than the latest complete month has no data", () => {
    expect(ask("revenue in march 2030", demo)).toMatchObject({ kind: "no_data", message: "There's no data for March 2030." });
  });
  it("not enough history", () => {
    const l = buildLedger([ev({ date: "2026-08-10", customerId: "A", type: "new" })]);
    expect(ask("why did revenue change", l, "2026-09-09")).toMatchObject({
      kind: "insufficient_history",
      message: "There isn't enough history to compare August 2026 with the period before.",
    });
  });
  it("help never has numbers (AC-S4-8)", () => {
    const a = ask("what's the meaning of life", demo);
    expect(a.kind).toBe("help");
    expect(a.message.startsWith("I can answer questions about")).toBe(true);
    expect(a.suggestions!.length).toBeGreaterThanOrEqual(4);
    expect(a.numbers).toBeUndefined();
    expect(numbersIn(a.message).size).toBe(0);
  });
  it("forecast with too little history", () => {
    const l = buildLedger([ev({ date: "2026-06-10", customerId: "A", type: "new" }), ev({ date: "2026-08-10", customerId: "A", type: "renewal" })]);
    expect(ask("revenue forecast", l, "2026-09-09")).toMatchObject({ kind: "no_forecast", message: "Forecast needs at least 6 months of data." });
  });
});

describe("numeric correctness per question type (AC-S4-3)", () => {
  const p1 = resolvePeriod("1m", TODAY);
  const p3 = resolvePeriod("3m", TODAY);
  const l = demo;

  it("revenue / MRR / customers match the shared definitions", () => {
    const rev = ask("What was revenue last month?", l).message;
    const chg = changePct(revenue(l, p1.cur), revenue(l, p1.prev))!;
    expect(rev).toBe(`Revenue for ${p1.label} was ${figureMoney(revenue(l, p1.cur))}, down ${fmtNum1(Math.abs(chg))}% from ${p1.prevLabel}.`);
    expect(ask("What is MRR this month?", l).message).toContain(figureMoney(mrrAt(l, p1.cur.end)));
    const cust = ask("how many customers", l).message;
    expect(cust).toContain(activeAt(l, p1.cur.end).toLocaleString("en-US"));
    expect(cust).toContain(`at the end of ${p1.label}`);
  });
  it("churn and conversion rates", () => {
    expect(ask("what is the churn rate", l).message).toBe(
      `Churn rate for ${p1.label} was ${fmtPct(avgMonthlyChurn(l, p1.cur)!)}, up from ${fmtPct(avgMonthlyChurn(l, p1.prev)!)} (${fmtPts(avgMonthlyChurn(l, p1.cur)! - avgMonthlyChurn(l, p1.prev)!)}).`,
    );
    const c = conversion(l, p1.cur).rate!;
    expect(ask("what is the conversion rate", l).message).toContain(`was ${fmtPct(c)}`);
    // multi-month churn is the average monthly rate, as on the dashboard (D2)
    expect(ask("churn over the last 3 months", l).message).toContain(`Average monthly churn rate for ${p3.label} was ${fmtPct(avgMonthlyChurn(l, p3.cur)!)}`);
  });
  it("new customers", () => {
    expect(ask("how many new customers last month", l).message).toContain(`totalled ${acquisitions(l, p1.cur).total}`);
  });
  it("why churn", () => {
    const m = ask("Why did churn change last month?", l).message;
    expect(m).toContain("from 3.1% to 4.8% (+1.7 pts)");
    expect(m).toMatch(/^Churn increased/);
    expect(m).toContain("The biggest change was in");
  });
  it("top products / countries / forecast", () => {
    const tp = ask("top products last month", l);
    expect(tp.message.startsWith(`Top products for ${p1.label}: `)).toBe(true);
    expect(tp.numbers!.length).toBeGreaterThanOrEqual(5);
    expect(tp.numbers![0].href).toContain("product=");
    const c = ask("best and worst countries", l);
    expect(c.message).toMatch(/^Best country for September 2026: .+ Weakest: /);
    const f = ask("revenue forecast", l);
    expect(f.message).toMatch(/^Revenue forecast: Oct 2026 \$/);
    expect(f.numbers).toHaveLength(3);
  });
  it("a named month answers for that month, and links only when it is the latest complete month", () => {
    const a = ask("What was MRR in march?", l);
    expect(a.period!.label).toBe("March 2026");
    expect(a.numbers![0].href).toBeUndefined();
    expect(ask("What was MRR in september?", l).numbers![0].href).toBe("/reports?metric=mrr");
  });
});

describe("guard passes on demo data for every intent and period", () => {
  it("never falls back to help for a supported question", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const qs = [...SUGGESTED_PROMPTS, "why did revenue increase in the last 12 months", "churn last quarter", "top products in august", "countries in the last 12 months", "how many customers in the last 3 months", "conversion last 12 months", "mrr in june 2026"];
    for (const q of qs) expect(ask(q, demo).kind, q).toBe("answer");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("dashboard KPI display === Ask KPI display (AC-S3-7)", () => {
  it("same values for each period", () => {
    const ws = makeWorkspace();
    const ctx = seedEvents(ws, generateDemoEvents("2026-09"));
    for (const [phrase, key] of [["this month", "1m"], ["in the last 3 months", "3m"], ["in the last 12 months", "12m"]] as const) {
      const d = getDashboard(ctx, key, NOW);
      const money = (k: string) => figureMoney(Math.round(d.kpis.find((x) => x.key === k)!.current!));
      expect(ask(`what is revenue ${phrase}`, demo).message).toContain(money("revenue"));
      expect(ask(`what is mrr ${phrase}`, demo).message).toContain(money("mrr"));
      expect(ask(`how many customers ${phrase}`, demo).message).toContain(String(d.kpis.find((x) => x.key === "customers")!.current!.toLocaleString("en-US")));
      expect(ask(`what is churn ${phrase}`, demo).message).toContain(fmtPct(d.kpis.find((x) => x.key === "churn")!.current!));
      expect(ask(`what is conversion ${phrase}`, demo).message).toContain(fmtPct(d.kpis.find((x) => x.key === "conversion")!.current!));
    }
    // KPI cards link into the drill-down
    expect(getDashboard(ctx, "3m", NOW).kpis.map((k) => k.href)).toEqual([
      "/reports?period=3m",
      "/reports?metric=mrr&period=3m",
      "/reports?metric=customers&period=3m",
      "/reports?metric=churn&period=3m",
      "/reports?metric=acquisition&period=3m",
    ]);
  });
});
