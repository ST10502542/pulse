// SLICE-3 acceptance (Ask Pulse). Independent of the builders' tests: the expected numbers are recomputed here from the RAW events
// with a small local simulation (no metrics.ts, no insights code), then compared with what the public `ask` service says.
import { countryName } from "@/lib/countries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/server/env";
import { fmtNum1 } from "@/lib/format";
import type { Ev } from "@/server/domain/metrics";
import { generateDemoEvents } from "@/server/seed/generator";
import { getDashboard } from "@/server/services/dashboard";
import { ask } from "@/server/services/ask";
import { signedMoney } from "@/server/insights/drivers";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const NOW = new Date("2026-10-09T12:00:00Z"); // demo "today": latest complete month = 2026-09
const HEADLINE = "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.";

// ---- independent raw-event simulation -------------------------------------------------------------------------------------------
const ORDER = { trial: 0, new: 1, renewal: 2, churn: 3 } as const;
const plus12 = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
};
type St = { date: string; active: boolean; mrr: number; expires: string | null };
function simulate(events: Ev[]) {
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.customerId.localeCompare(b.customerId) || ORDER[a.type] - ORDER[b.type]);
  const hist = new Map<string, St[]>();
  const churned: { date: string }[] = [];
  for (const e of sorted) {
    const h = hist.get(e.customerId) ?? [];
    hist.set(e.customerId, h);
    const last = h.at(-1);
    const wasActive = !!last?.active && (last.expires === null || e.date <= last.expires);
    if (e.type === "trial") continue;
    if (e.type === "churn") {
      if (wasActive) {
        churned.push({ date: e.date });
        h.push({ date: e.date, active: false, mrr: 0, expires: null });
      }
      continue;
    }
    const annual = e.billing === "annual";
    h.push({ date: e.date, active: true, mrr: annual ? Math.round(e.amountCents / 12) : e.amountCents, expires: annual ? plus12(e.date) : null });
  }
  const live = (d: string) =>
    [...hist.values()].map((h) => h.filter((s) => s.date <= d).at(-1)).filter((s): s is St => !!s && s.active && (s.expires === null || d < s.expires));
  const inR = (d: string, a: string, b: string) => d >= a && d <= b;
  return {
    revenue: (a: string, b: string) => events.filter((e) => (e.type === "new" || e.type === "renewal") && inR(e.date, a, b)).reduce((s, e) => s + e.amountCents, 0),
    count: (type: Ev["type"], a: string, b: string, seg?: Ev["segment"]) => events.filter((e) => e.type === type && inR(e.date, a, b) && (!seg || e.segment === seg)).length,
    activeAt: (d: string) => live(d).length,
    mrrAt: (d: string) => live(d).reduce((s, x) => s + x.mrr, 0),
    churnedIn: (a: string, b: string) => churned.filter((c) => inR(c.date, a, b)).length,
    churnRate(a: string, b: string) {
      const dayBefore = new Date(Date.parse(`${a}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      const base = live(dayBefore).length;
      return (this.churnedIn(a, b) / base) * 100;
    },
  };
}
const pct = (cur: number, prev: number) => ((cur - prev) / prev) * 100;
const nums = (s: string) => new Set((s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "")));
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);

describe("demo workspace, recomputed from raw events", () => {
  const raw = generateDemoEvents("2026-09");
  const sim = simulate(raw);
  const ws = makeWorkspace();
  const ctx = seedEvents(ws, raw);

  it("AC-S4-2: headline sentence; every planted number matches the raw data", async () => {
    const dRev = pct(sim.revenue("2026-09-01", "2026-09-30"), sim.revenue("2026-08-01", "2026-08-31"));
    const ent = [sim.count("new", "2026-08-01", "2026-08-31", "Enterprise"), sim.count("new", "2026-09-01", "2026-09-30", "Enterprise")];
    const rates = [sim.churnRate("2026-08-01", "2026-08-31"), sim.churnRate("2026-09-01", "2026-09-30")];
    expect(fmtNum1(dRev)).toBe("-8.4");
    expect(ent).toEqual([47, 39]);
    expect(fmtNum1(pct(ent[1], ent[0]))).toBe("-17");
    expect([fmtNum1(rates[0]), fmtNum1(rates[1])]).toEqual(["3.1", "4.8"]);

    const a = await ask(ctx, "Why did revenue decrease this month?", NOW);
    expect(a.kind).toBe("answer");
    expect(a.label).toBe("Pulse analysis");
    expect(a.message).toBe(HEADLINE);
    for (const n of ["8.4%", "17%", "3.1%", "4.8%"]) expect(a.message).toContain(n);
    expect(a.message).toMatch(/^Revenue decreased/);
    expect(a.premiseCorrected).toBe(false);
  });

  it("AC-S4-4/5: contributions are additive to the cent and equal the raw total; rows carry label/effect/context/links", async () => {
    const a = await ask(ctx, "Why did revenue decrease this month?", NOW);
    const rawTotal = sim.revenue("2026-09-01", "2026-09-30") - sim.revenue("2026-08-01", "2026-08-31");
    const rows = a.numbers!;
    const total = rows.at(-1)!;
    expect(total.label).toBe("Total change");
    expect(total.total).toBe(true);
    expect(cents(total.effect!)).toBe(rawTotal);
    expect(total.effect).toBe(signedMoney(rawTotal));
    const parts = rows.slice(0, -1);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts.reduce((s, r) => s + cents(r.effect!), 0)).toBe(rawTotal); // exact, to the cent
    const entRow = rows.find((r) => r.label === "New customers: Enterprise")!;
    expect(entRow.context).toMatch(/^Enterprise acquisitions 47 → 39, -17%; new revenue last period \$/);
    expect(entRow.href).toMatch(/^\/reports\?/);
    const churn = rows.find((r) => r.label === "Churned customers")!;
    expect(churn.context).toBe("Churn 3.1% → 4.8%");
    expect(churn.href).toMatch(/^\/reports\?/);
  });

  it("AC-S4-3 (revenue/KPI): every number in a KPI answer equals a raw-computed value", async () => {
    const rev = [sim.revenue("2026-09-01", "2026-09-30"), sim.revenue("2026-08-01", "2026-08-31")];
    const r = await ask(ctx, "What was revenue last month?", NOW);
    // "$X for September 2026 ... down 8.4% from August 2026": all numbers are the value, the change, and the two period labels
    const allowed = new Set(["2026", "8.4", ...nums(`${(rev[0] / 100 / 1e6).toPrecision(3)} ${(rev[0] / 100 / 1e3).toPrecision(3)}`)]);
    for (const n of nums(r.message)) expect(allowed.has(n), `unexpected number ${n} in "${r.message}"`).toBe(true);
    expect(r.message).toContain(`down ${fmtNum1(Math.abs(pct(rev[0], rev[1])))}%`);

    const cust = await ask(ctx, "How many customers do we have?", NOW);
    expect(nums(cust.message)).toContain(String(sim.activeAt("2026-09-30")));

    const mrr = await ask(ctx, "What is MRR this month?", NOW);
    const m = sim.mrrAt("2026-09-30") / 100;
    const shown = [...nums(mrr.message)].filter((n) => n !== "2026");
    expect(shown.some((n) => Math.abs(Number(n) * (m >= 1e6 ? 1e6 : 1e3) - m) / m < 0.005)).toBe(true);

    const ch = await ask(ctx, "What is the churn rate?", NOW);
    expect(ch.message).toContain(`${fmtNum1(sim.churnRate("2026-09-01", "2026-09-30"))}%`);
    expect(ch.message).toContain(`${fmtNum1(sim.churnRate("2026-08-01", "2026-08-31"))}%`);

    const conv = await ask(ctx, "What is the conversion rate?", NOW);
    const c = (sim.count("new", "2026-09-01", "2026-09-30") / sim.count("trial", "2026-09-01", "2026-09-30")) * 100;
    expect(conv.message).toContain(`${fmtNum1(c)}%`);

    const acq = await ask(ctx, "How many new customers last month?", NOW);
    expect(nums(acq.message)).toContain(String(sim.count("new", "2026-09-01", "2026-09-30")));
  });

  it("AC-S4-3 (why churn / products / countries / forecast): numbers come from the data", async () => {
    const wc = await ask(ctx, "Why did churn change last month?", NOW);
    expect(wc.message).toContain(`${fmtNum1(sim.churnRate("2026-08-01", "2026-08-31"))}%`);
    expect(wc.message).toContain(`${sim.churnedIn("2026-09-01", "2026-09-30")} customers churned`);
    expect(wc.message).toContain(`${sim.churnedIn("2026-08-01", "2026-08-31")} in August 2026`);

    // top products: shares must sum to ~100 with the list; revenue of the top product equals the raw group sum
    const tp = await ask(ctx, "What are the top products last month?", NOW);
    const byProduct = new Map<string, number>();
    for (const e of raw) if ((e.type === "new" || e.type === "renewal") && e.date >= "2026-09-01" && e.date <= "2026-09-30") byProduct.set(e.product, (byProduct.get(e.product) ?? 0) + e.amountCents);
    const top = [...byProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [name] of top) expect(tp.message).toContain(name);
    expect(tp.message.indexOf(top[0][0])).toBeLessThan(tp.message.indexOf(top[1][0]));

    const byCountry = new Map<string, number>();
    for (const e of raw) if ((e.type === "new" || e.type === "renewal") && e.date >= "2026-09-01" && e.date <= "2026-09-30") byCountry.set(e.country, (byCountry.get(e.country) ?? 0) + e.amountCents);
    const ranked = [...byCountry.entries()].sort((a, b) => b[1] - a[1]);
    const co = await ask(ctx, "Which countries performed best and worst last month?", NOW);
    const best = countryName(ranked[0][0]);
    expect(co.message).toContain(`Best country for September 2026: ${best}`);

    const f = await ask(ctx, "What is the revenue forecast?", NOW);
    expect(f.kind).toBe("answer");
    expect(f.message).toMatch(/^Revenue forecast: Oct 2026 \$/);
  });

  it("AC-S3-7: dashboard KPI values equal Ask Pulse values for the same period", async () => {
    const d = getDashboard(ctx, "1m", NOW);
    const k = (key: string) => d.kpis.find((x) => x.key === key)!;
    expect(k("customers").current).toBe(sim.activeAt("2026-09-30"));
    expect(Math.round(k("mrr").current!)).toBe(sim.mrrAt("2026-09-30"));
    expect(Math.round(k("revenue").current!)).toBe(sim.revenue("2026-09-01", "2026-09-30"));
    expect(fmtNum1(k("churn").current!)).toBe(fmtNum1(sim.churnRate("2026-09-01", "2026-09-30")));
    const a = await ask(ctx, "What is churn this month?", NOW);
    expect(a.message).toContain(`${fmtNum1(k("churn").current!)}%`);
    const r = await ask(ctx, "What is revenue this month?", NOW);
    expect(r.message).toContain(`${fmtNum1(Math.abs(k("revenue").change!))}%`);
    expect(d.kpis.every((x) => x.href.startsWith("/reports"))).toBe(true); // AC-S3-8 precondition: real links
  });
});

describe("AC-S4-4 bridge on a hand-built fixture (annual customers per D1/D4)", () => {
  // today 2026-09-09 -> August vs July. Dollars: A 50->50 flat, B 40->60 up, C 30->25 down, E 20->churn, F new Enterprise 100,
  // D annual 1200 billed in July only (retained, "renewal timing").
  const rows = [
    ev({ date: "2026-06-01", customerId: "A", type: "new", amountCents: 5000 }),
    ev({ date: "2026-06-02", customerId: "B", type: "new", amountCents: 4000, segment: "Mid-Market" }),
    ev({ date: "2026-06-03", customerId: "C", type: "new", amountCents: 3000, segment: "Enterprise" }),
    ev({ date: "2026-06-04", customerId: "E", type: "new", amountCents: 2000 }),
    ev({ date: "2026-07-10", customerId: "D", type: "new", amountCents: 120_000, billing: "annual", segment: "Enterprise" }),
    ev({ date: "2026-07-01", customerId: "A", type: "renewal", amountCents: 5000 }),
    ev({ date: "2026-07-02", customerId: "B", type: "renewal", amountCents: 4000, segment: "Mid-Market" }),
    ev({ date: "2026-07-03", customerId: "C", type: "renewal", amountCents: 3000, segment: "Enterprise" }),
    ev({ date: "2026-07-04", customerId: "E", type: "renewal", amountCents: 2000 }),
    ev({ date: "2026-08-01", customerId: "A", type: "renewal", amountCents: 5000 }),
    ev({ date: "2026-08-02", customerId: "B", type: "renewal", amountCents: 6000, segment: "Mid-Market" }),
    ev({ date: "2026-08-03", customerId: "C", type: "renewal", amountCents: 2500, segment: "Enterprise" }),
    ev({ date: "2026-08-15", customerId: "E", type: "churn" }),
    ev({ date: "2026-08-20", customerId: "F", type: "new", amountCents: 10_000, segment: "Enterprise" }),
  ];
  it("exact contributions; annual customer between billings is not churn", async () => {
    const ctx = seedEvents(makeWorkspace(), rows);
    const total = 5000 + 6000 + 2500 + 10_000 - (5000 + 4000 + 3000 + 2000 + 120_000);
    const a = await ask(ctx, "Why did revenue change this month?", new Date("2026-09-09T12:00:00Z"));
    const r = a.numbers!;
    expect(r.at(-1)!.effect).toBe(signedMoney(total));
    const contribs = r.slice(0, -1).map((x) => cents(x.effect!));
    expect(contribs.reduce((s, c) => s + c, 0)).toBe(total);
    // each known contribution appears exactly: new Ent +100, churn -20, up +20, down -5, annual timing -1200
    for (const c of [10_000, -2000, 2000, -500, -120_000]) expect(contribs, `missing ${c}`).toContain(c);
    const eff = (l: string) => cents(r.find((x) => x.label === l)!.effect!);
    expect(eff("New customers: Enterprise")).toBe(10_000);
    expect(eff("Churned customers")).toBe(-2000);
    expect(eff("Retained: expansion")).toBe(2000);
    expect(eff("Retained: contraction")).toBe(-500);
    expect(eff("Annual billing timing")).toBe(-120_000);
    expect(a.message).toMatch(/^Revenue decreased /);
  });
});

describe("AC-S4-7 direction honesty / AC-S4-8..10 / AC-S4-6 periods", () => {
  const ws = makeWorkspace();
  const ctx = seedEvents(ws, generateDemoEvents("2026-09"));
  it("a revenue rise asked as 'decrease' is corrected (and vice versa)", async () => {
    // Demo: Sep fell. Ask about 12 months earlier month by asking for a named month where revenue rose, then phrase it as decrease.
    const raw = generateDemoEvents("2026-09");
    const sim = simulate(raw);
    let found: string | null = null;
    for (const [m, prev, name] of [["2026-08", "2026-07", "august"], ["2026-07", "2026-06", "july"], ["2026-06", "2026-05", "june"], ["2026-05", "2026-04", "may"]] as const) {
      const last = (x: string) => new Date(Date.UTC(+x.slice(0, 4), +x.slice(5), 0)).getUTCDate();
      if (sim.revenue(`${m}-01`, `${m}-${last(m)}`) > sim.revenue(`${prev}-01`, `${prev}-${last(prev)}`)) { found = name; break; }
    }
    expect(found, "demo should contain a month where revenue rose").not.toBeNull();
    const q = found === "may" ? "in may" : `in ${found}`;
    const wrong = await ask(ctx, `Why did revenue decrease ${q}?`, NOW);
    expect(wrong.message.startsWith("Revenue actually increased")).toBe(true);
    const right = await ask(ctx, `Why did revenue increase ${q}?`, NOW);
    expect(right.message.startsWith("Revenue increased")).toBe(true);
    const sep = await ask(ctx, "Why did revenue increase this month?", NOW);
    expect(sep.message.startsWith("Revenue actually decreased 8.4%")).toBe(true);
  });
  it("unrecognised -> help, no invented numbers", async () => {
    const a = await ask(ctx, "What will the weather be like?", NOW);
    expect(a.kind).toBe("help");
    expect(a.message.startsWith("I can answer questions about")).toBe(true);
    expect(a.suggestions!.length).toBeGreaterThanOrEqual(4);
    expect(nums(a.message).size).toBe(0);
    expect(a.numbers ?? []).toHaveLength(0);
  });
  it("no data for the period / empty workspace", async () => {
    expect(await ask(ctx, "What was revenue in March 2031?", NOW)).toMatchObject({ kind: "no_data" });
    const empty = makeWorkspace().ctx;
    expect(await ask(empty, "Why did revenue decrease this month?", NOW)).toMatchObject({
      kind: "empty_workspace",
      message: "Load demo data or import a CSV to start asking questions.",
    });
  });
  it("period phrases: last month, 3 months, 12 months, named month change the label", async () => {
    const lbl = async (q: string) => (await ask(ctx, q, NOW)).period?.label;
    expect(await lbl("revenue last month")).toBe("September 2026");
    expect(await lbl("revenue in the last 3 months")).toMatch(/Jul.*Sep|3 months/i);
    expect(await lbl("revenue in the last 12 months")).not.toBe("September 2026");
    expect(await lbl("revenue in march")).toBe("March 2026");
  });
});

describe("AC-S4-11 limits and speed", () => {
  const ctx = makeWorkspace().ctx;
  it("500 ok, 501 rejected with the exact message", async () => {
    await expect(ask(ctx, "x".repeat(500), NOW)).resolves.toBeTruthy();
    await expect(ask(ctx, "x".repeat(501), NOW)).rejects.toMatchObject({ code: "VALIDATION", fieldErrors: { question: ["Questions are limited to 500 characters."] } });
  });
  it("adversarial 500-char inputs answer in < 100 ms", async () => {
    const dctx = seedEvents(makeWorkspace(), generateDemoEvents("2026-09"));
    await ask(dctx, "warm up", NOW); // ledger cached; time only the question handling
    for (const q of ["a".repeat(500), "1,".repeat(250), "(a+)+$".repeat(80), "why ".repeat(125), "in may ".repeat(71), "9".repeat(500)]) {
      const t = performance.now();
      await ask(dctx, q.slice(0, 500), NOW);
      expect(performance.now() - t, q.slice(0, 12)).toBeLessThan(100);
    }
  });
});

describe("AC-S4-12 LLM guard", () => {
  const orig = { m: env.OLLAMA_MODEL, l: env.ASSISTANT_LLM };
  afterEach(() => {
    env.OLLAMA_MODEL = orig.m;
    env.ASSISTANT_LLM = orig.l;
    vi.unstubAllGlobals();
  });
  const ctx = seedEvents(makeWorkspace(), generateDemoEvents("2026-09"));
  const reply = (response: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ response }), { status: 200 })));
  const Q = "Why did revenue decrease this month?";
  it("off: no network at all, deterministic text", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    env.ASSISTANT_LLM = "off";
    env.OLLAMA_MODEL = "m";
    expect((await ask(ctx, Q, NOW)).message).toBe(HEADLINE);
    expect(f).not.toHaveBeenCalled();
  });
  it("on but unreachable: feature still works", async () => {
    env.ASSISTANT_LLM = "auto";
    env.OLLAMA_MODEL = "m";
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("ECONNREFUSED"))));
    const a = await ask(ctx, Q, NOW);
    expect(a).toMatchObject({ message: HEADLINE, label: "Pulse analysis" });
  });
  it("on: same numbers used; invented, dropped or altered numbers rejected", async () => {
    env.ASSISTANT_LLM = "auto";
    env.OLLAMA_MODEL = "m";
    reply("Sales fell 8.4% as enterprise sign-ups dropped 17% and churn went from 3.1% to 4.8%.");
    expect(await ask(ctx, Q, NOW)).toMatchObject({ label: "Local AI", message: expect.stringContaining("Sales fell 8.4%") });
    for (const bad of [
      "Sales fell 8.4% as enterprise sign-ups dropped 17% and churn went from 3.1% to 4.9%.", // altered
      "Sales fell 8.4% as churn went from 3.1% to 4.8%.", // dropped 17
      "Sales fell 8.4% as sign-ups dropped 17% and churn went from 3.1% to 4.8% across 12 regions.", // invented
    ]) {
      reply(bad);
      expect(await ask(ctx, Q, NOW), bad).toMatchObject({ label: "Pulse analysis", message: HEADLINE });
    }
  });
});

describe("AC-S4-13 read-only and no question logging", () => {
  it("the question text never reaches any console channel and rate limit is enforced", async () => {
    const ctx = makeWorkspace().ctx;
    const spies = (["log", "error", "warn", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await ask(ctx, "tell me about quokka-7731 revenue", NOW);
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain("quokka-7731");
      s.mockRestore();
    }
    for (let i = 0; i < 29; i++) await ask(ctx, "help", NOW);
    await expect(ask(ctx, "help", NOW)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

// ---- D6 round 2: independent verification on all 3 anchors, straight from raw events ----------------------------------------------
const lastDay = (ym: string) => `${ym}-${String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate()).padStart(2, "0")}`;
const addM = (ym: string, n: number) => {
  const t = +ym.slice(0, 4) * 12 + (+ym.slice(5) - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

describe.each([
  ["2026-09", "2026-10-09"],
  ["2027-01", "2027-02-09"],
  ["2028-02", "2028-03-09"],
])("D6.5 anchor %s: sentence, table and raw events agree", (Qm, today) => {
  const Pm = addM(Qm, -1);
  const [q0, q1, p0, p1] = [`${Qm}-01`, lastDay(Qm), `${Pm}-01`, lastDay(Pm)];
  const raw = generateDemoEvents(Qm);
  const sim = simulate(raw);
  const ctx = seedEvents(makeWorkspace(), raw);
  const billed = (e: Ev) => e.type === "new" || e.type === "renewal";
  const inR = (e: Ev, a: string, b: string) => e.date >= a && e.date <= b;
  const firstBill = new Map<string, string>();
  for (const e of [...raw].sort((a, b) => a.date.localeCompare(b.date))) if (billed(e) && !firstBill.has(e.customerId)) firstBill.set(e.customerId, e.date);
  const sum = (f: (e: Ev) => boolean) => raw.filter(f).reduce((s, e) => s + e.amountCents, 0);
  const newRev = (a: string, b: string, seg?: string) => sum((e) => billed(e) && inR(e, a, b) && (!seg || e.segment === seg) && (firstBill.get(e.customerId)! >= a && firstBill.get(e.customerId)! <= b));
  const total = sum((e) => billed(e) && inR(e, q0, q1)) - sum((e) => billed(e) && inR(e, p0, p1));
  const qChurners = new Set(raw.filter((e) => e.type === "churn" && inR(e, q0, q1)).map((e) => e.customerId));
  const churnLine = [...qChurners]
    .filter((id) => firstBill.get(id)! < q0 && raw.some((e) => e.customerId === id && billed(e) && inR(e, p0, p1)))
    .reduce((s, id) => s + sum((e) => e.customerId === id && billed(e) && inR(e, q0, q1)) - sum((e) => e.customerId === id && billed(e) && inR(e, p0, p1)), 0);

  it("exact D6.5 sentence", async () => {
    const a = await ask(ctx, "Why did revenue decrease this month?", new Date(`${today}T12:00:00Z`));
    expect(a.message).toBe(HEADLINE);
    expect(a.premiseCorrected).toBe(false);
  });

  it("planted numbers in raw events: revenue -8.4%, Enterprise 47 -> 39 (-17%), churn 3.1% -> 4.8%", () => {
    expect(fmtNum1(pct(sim.revenue(q0, q1), sim.revenue(p0, p1)))).toBe("-8.4");
    expect([sim.count("new", p0, p1, "Enterprise"), sim.count("new", q0, q1, "Enterprise")]).toEqual([47, 39]);
    expect([fmtNum1(sim.churnRate(p0, p1)), fmtNum1(sim.churnRate(q0, q1))]).toEqual(["3.1", "4.8"]);
  });

  it("table rows sum to the raw total change to the cent; line values match raw per-customer sums", async () => {
    const a = await ask(ctx, "Why did revenue decrease this month?", new Date(`${today}T12:00:00Z`));
    const rows = a.numbers!;
    expect(cents(rows.at(-1)!.effect!)).toBe(total);
    expect(rows.slice(0, -1).reduce((s, r) => s + cents(r.effect!), 0)).toBe(total);
    const eff = (l: string) => cents(rows.find((r) => r.label === l)!.effect!);
    expect(eff("Churned customers")).toBe(churnLine);
    for (const seg of ["Enterprise", "Mid-Market", "SMB"] as const) {
      const row = rows.find((r) => r.label === `New customers: ${seg}`);
      expect(row ? cents(row.effect!) : 0, seg).toBe(newRev(q0, q1, seg));
    }
  });

  it("every driver the sentence names has a table row pointing the same way", async () => {
    const a = await ask(ctx, "Why did revenue decrease this month?", new Date(`${today}T12:00:00Z`));
    const rows = a.numbers!;
    const churn = rows.find((r) => r.label === "Churned customers")!;
    expect(cents(churn.effect!)).toBeLessThan(0); // "churn losses"
    // churn is the largest negative line
    for (const r of rows.slice(0, -1)) if (r !== churn) expect(cents(r.effect!)).toBeGreaterThan(cents(churn.effect!));
    // "churn increased from 3.1% to 4.8%": the churn row's context says the same, rate really rose in raw data
    expect(churn.context).toBe("Churn 3.1% → 4.8%");
    expect(sim.churnRate(q0, q1)).toBeGreaterThan(sim.churnRate(p0, p1));
    // "outweighed new-customer revenue ... enterprise acquisition fell": new-customer revenue really is lower than last month's,
    // Enterprise is the segment that declined most, and the Enterprise row's context shows the count falling
    expect(newRev(q0, q1)).toBeLessThan(newRev(p0, p1));
    const drop = (seg: string) => newRev(q0, q1, seg) - newRev(p0, p1, seg);
    expect(drop("Enterprise")).toBeLessThan(drop("Mid-Market"));
    expect(drop("Enterprise")).toBeLessThan(drop("SMB"));
    expect(rows.find((r) => r.label === "New customers: Enterprise")!.context).toMatch(/^Enterprise acquisitions 47 → 39, -17%; new revenue last period \$/);
    expect(Math.abs(churn.effect ? cents(churn.effect) : 0)).toBeGreaterThanOrEqual(0.1 * Math.abs(total));
  });

  it("annual billing timing is < 10% of |total change|", async () => {
    const a = await ask(ctx, "Why did revenue decrease this month?", new Date(`${today}T12:00:00Z`));
    const timing = a.numbers!.find((r) => r.label === "Annual billing timing");
    expect(timing ? Math.abs(cents(timing.effect!)) : 0).toBeLessThan(0.1 * Math.abs(total));
    // independent: billed annual renewals in either month, as a share of the total change
    const annual = sum((e) => e.type === "renewal" && e.billing === "annual" && (inR(e, q0, q1) || inR(e, p0, p1)));
    expect(annual).toBeLessThan(0.1 * Math.abs(total));
  });
});

describe.each([[3], [12]])("D6.3 %i-month periods: lifecycle classification by actual join/churn timing", (n) => {
  const Q = "2026-10"; // asked on 2026-10-09 -> Q = the last n complete months ending 2026-09
  const start = addM("2026-10", -n); // first month of Q
  const base = addM(start, -n); // first month of P
  const day = (i: number, d = "05") => `${addM(base, i)}-${d}`;
  const bills = (id: string, from: number, to: number): Ev[] =>
    Array.from({ length: to - from + 1 }, (_, k) => ev({ customerId: id, date: day(from + k), type: k === 0 && from > 0 ? "new" : k === 0 ? "new" : "renewal" }));
  const j = n === 3 ? 1 : 6; // J joins mid-P (month index j) and is billed in both periods
  const rows = [
    ...bills("K", 0, 2 * n - 1), // steady
    ...bills("J", j, 2 * n - 1), // joined during the previous period
    ...bills("C", 0, n), // billed through the first month of Q ...
    ev({ customerId: "C", date: day(n + 1, "15"), type: "churn" }), // ... churns in month 2 of Q
    ...bills("N", n + 1, 2 * n - 1), // new in month 2 of Q
  ];
  const q = n === 3 ? "last 3 months" : "last 12 months";
  void Q;
  it("joiner is not 'retained up', month-2 churner is churned, new is new; rows sum to total", async () => {
    const ctx = seedEvents(makeWorkspace(), rows);
    const a = await ask(ctx, `Why did revenue change in the ${q}?`, new Date("2026-10-09T12:00:00Z"));
    expect(a.kind).toBe("answer");
    const r = a.numbers!;
    const eff = (l: string) => { const x = r.find((y) => y.label === l); return x ? cents(x.effect!) : 0; };
    const u = 10_000;
    expect(eff("New customers: SMB")).toBe((n - 1) * u);
    expect(eff("Churned customers")).toBe(-(n - 1) * u);
    expect(eff("Full period for recent joiners")).toBe(j * u);
    expect(eff("Retained: expansion")).toBe(0);
    expect(eff("Retained: contraction")).toBe(0);
    expect(eff("Annual billing timing")).toBe(0);
    expect(cents(r.at(-1)!.effect!)).toBe(j * u);
    expect(r.slice(0, -1).reduce((s, x) => s + cents(x.effect!), 0)).toBe(j * u);
    expect(a.message).toMatch(/^Revenue increased /);
  });
});
