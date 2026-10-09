import { describe, expect, it } from "vitest";
import { buildLedger, type Ev } from "@/server/domain/metrics";
import { revenueBridge } from "@/server/insights/drivers";
import { execute } from "@/server/insights/answer";
import { parse } from "@/server/insights/parse";
import { generateDemoEvents } from "@/server/seed/generator";
import { mulberry32 } from "@/server/seed/data";
import { ev } from "../helpers";

// The sentence and the table read ONE quantity (billed-revenue bridge, D6.1): they can never disagree.
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
const ask = (q: string, l: ReturnType<typeof buildLedger>, today: string) => execute(parse(q), l, today);
const LABEL_OF: [RegExp, string][] = [
  [/churn losses/, "Churned customers"],
  [/downgrades/, "Retained: contraction"],
  [/upgrades/, "Retained: expansion"],
  [/annual renewal timing/, "Annual renewal timing"],
  [/customers who joined last period/, "Joined last period (full period this time)"],
  [/reactivations/, "Reactivations"],
  [/other changes/, "Other"],
  [/new (SMB|mid-market|enterprise) customer revenue/i, "New customers"],
];

function check(l: ReturnType<typeof buildLedger>, today: string, why: string) {
  for (const q of ["this month", "in the last 3 months", "in the last 12 months"]) {
    const a = ask(`Why did revenue ${why} ${q}?`, l, today);
    if (a.kind !== "answer") continue;
    const rows = a.numbers!;
    const total = cents(rows.at(-1)!.effect!);
    // (a) rows sum to the total change, to the cent
    expect(rows.slice(0, -1).reduce((n, r) => n + cents(r.effect!), 0), `${q} sum`).toBe(total);
    // (b) every driver named in the sentence has a row whose Effect points the same way as the total
    for (const [re, label] of LABEL_OF) {
      if (!re.test(a.message)) continue;
      const named = rows.filter((r) => r.label.startsWith(label) && (label !== "New customers" || r.label.toLowerCase().endsWith(re.exec(a.message)![1].toLowerCase())));
      expect(named.length, `${q}: "${a.message}" names ${label} without a row`).toBeGreaterThan(0);
      for (const r of named) expect(Math.sign(cents(r.effect!)), `${q}: ${r.label}`).toBe(Math.sign(total));
    }
  }
}

describe("sentence and table agree (D6.1, D6.2)", () => {
  it.each([
    ["2026-09", "2026-10-09"],
    ["2027-01", "2027-02-15"],
    ["2028-02", "2028-03-01"],
  ])("demo anchor %s, 1m / 3m / 12m", (anchor, today) => {
    check(buildLedger(generateDemoEvents(anchor)), today, "change");
  });

  it("50 random fixtures", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rnd = mulberry32(seed);
      const events: Ev[] = [];
      for (let c = 0; c < 30; c++) {
        const id = `C${c}`;
        const annual = rnd() < 0.4;
        const segment = (["SMB", "Mid-Market", "Enterprise"] as const)[Math.floor(rnd() * 3)];
        let price = 1200 * (1 + Math.floor(rnd() * 5));
        for (let m = 1; m <= 8; m++) {
          const r = rnd();
          const date = `2026-${String(m).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 27)).padStart(2, "0")}`;
          if (r < 0.1) events.push(ev({ date, customerId: id, type: "churn", segment }));
          else if (r < 0.45) {
            if (rnd() < 0.3) price = Math.max(100, price + (rnd() < 0.5 ? -100 : 100));
            events.push(ev({ date, customerId: id, type: rnd() < 0.5 ? "new" : "renewal", segment, amountCents: annual ? price * 12 : price, billing: annual ? "annual" : "monthly" }));
          }
        }
      }
      check(buildLedger(events), "2026-09-09", "change");
    }
  });

  it("D6.4: annual billing leaves the planted comparison with no timing swing on every anchor", () => {
    for (const [anchor, p, q] of [["2026-09", "2026-09", "2026-08"], ["2027-01", "2027-01", "2026-12"], ["2028-02", "2028-02", "2028-01"]]) {
      const b = revenueBridge(buildLedger(generateDemoEvents(anchor)), { start: `${p}-01`, end: `${p}-28` }, { start: `${q}-01`, end: `${q}-28` });
      expect(Math.abs(b.lines.find((x) => x.key === "timing")!.cents), anchor).toBeLessThan(0.1 * Math.abs(b.totalChange));
    }
  });
});

describe("multi-month lifecycle classification (D6.3)", () => {
  // 3m: current Jun-Aug, previous Mar-May.
  const rows: Ev[] = [
    ev({ date: "2026-01-05", customerId: "E", type: "new" }),
    ev({ date: "2026-01-06", customerId: "X", type: "new" }),
    ...["02", "03", "04", "05", "06", "07", "08"].map((m) => ev({ date: `2026-${m}-05`, customerId: "E", type: "renewal" })),
    ...["02", "03", "04", "05", "06"].map((m) => ev({ date: `2026-${m}-06`, customerId: "X", type: "renewal" })),
    ev({ date: "2026-07-06", customerId: "X", type: "churn" }), // churns in month 2 of the current period, after paying month 1
    ev({ date: "2026-04-07", customerId: "J", type: "new" }), // joins mid previous period
    ...["05", "06", "07", "08"].map((m) => ev({ date: `2026-${m}-07`, customerId: "J", type: "renewal" })),
  ];
  const l = buildLedger(rows);
  const b = revenueBridge(l, { start: "2026-06-01", end: "2026-08-31" }, { start: "2026-03-01", end: "2026-05-31" });
  const line = (k: string) => b.lines.find((x) => x.key === k)!.cents;

  it("a customer who joined mid previous period is not 'retained up'; a month-2 churner is churn, not 'retained down'", () => {
    expect(line("joined")).toBe(10_000); // J: 2 bills in the previous window, 3 in this one
    expect(line("churn")).toBe(-20_000); // X: 3 bills before, 1 now
    expect(line("expansion")).toBe(0);
    expect(line("contraction")).toBe(0);
    expect(b.lines.reduce((n, x) => n + x.cents, 0)).toBe(b.totalChange);
  });
});

describe("product names with digits (D6.7)", () => {
  it("'Plan 2' does not trip the number guard", () => {
    const l = buildLedger([
      ev({ date: "2026-07-10", customerId: "A", type: "new", product: "Plan 2" }),
      ev({ date: "2026-08-10", customerId: "A", type: "renewal", product: "Plan 2" }),
    ]);
    const a = ask("What are my top products last month?", l, "2026-09-09");
    expect(a.kind).toBe("answer");
    expect(a.message).toContain("Plan 2");
  });
});
