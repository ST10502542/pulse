// SLICE-6 acceptance (AC-S10-1..8, AC-S1-9 for report URLs, release hardening). Black-box on the public services; expected
// figures come from an independent loop over the raw rows below, never from metrics.ts.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { report } from "@/server/db/schema";
import type { Ev } from "@/server/domain/metrics";
import { AppError } from "@/server/errors";
import { ask } from "@/server/services/ask";
import { loadDemoData } from "@/server/services/data";
import { ensureLatestReport, ensureLatestReportOutcome, generateReportNow, generateWeeklyReport, getReport, listReports } from "@/server/services/reports";
import { runDueReports, startReportScheduler } from "@/server/scheduler";
import { register } from "@/instrumentation";
import { ev, makeWorkspace, seedEvents } from "../helpers";
import { addDays, latestCompleteMonth, todayIn } from "@/server/domain/dates";


const ROOT = process.cwd();
const NOW = new Date("2026-10-09T12:00:00Z"); // Friday; latest complete week Mon Sep 28 - Sun Oct 4
const rowsOf = (workspaceId: string) => db.select().from(report).where(eq(report.workspaceId, workspaceId)).all();

// Aug-Sep history, a full previous week (Sep 21-27) and a full week (Sep 28 - Oct 4).
const data: Ev[] = [
  ev({ date: "2026-08-12", customerId: "A", type: "new", amountCents: 50_000, segment: "Enterprise", country: "DE", product: "Scale" }),
  ev({ date: "2026-08-20", customerId: "B", type: "new", amountCents: 20_000 }),
  ev({ date: "2026-09-10", customerId: "A", type: "renewal", amountCents: 50_000, segment: "Enterprise", country: "DE", product: "Scale" }),
  ev({ date: "2026-09-22", customerId: "C", type: "new", amountCents: 10_000, country: "GB", product: "Growth" }),
  ev({ date: "2026-09-23", customerId: "D", type: "trial" }),
  ev({ date: "2026-09-29", customerId: "E", type: "new", amountCents: 30_000, country: "GB", product: "Growth" }),
  ev({ date: "2026-09-29", customerId: "H", type: "new", amountCents: 7_550, country: "FR", product: "Starter" }),
  ev({ date: "2026-09-30", customerId: "B", type: "churn" }),
  ev({ date: "2026-10-01", customerId: "F", type: "trial" }),
  ev({ date: "2026-10-02", customerId: "G", type: "trial" }),
  ev({ date: "2026-10-04", customerId: "C", type: "renewal", amountCents: 12_000, country: "GB", product: "Growth" }),
];

/** Independent recompute for a Mon-Sun week, monthly billing only. */
function raw(rows: Ev[], start: string, end: string) {
  const w = rows.filter((e) => e.date >= start && e.date <= end);
  const state = new Map<string, number>(); // customer -> latest monthly amount while active
  for (const e of rows.filter((x) => x.date <= end).sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.type === "new" || e.type === "renewal") state.set(e.customerId, e.amountCents);
    if (e.type === "churn") state.delete(e.customerId);
  }
  return {
    revenue: w.filter((e) => e.type === "new" || e.type === "renewal").reduce((n, e) => n + e.amountCents, 0),
    newCustomers: w.filter((e) => e.type === "new").length,
    churned: w.filter((e) => e.type === "churn").length,
    trials: w.filter((e) => e.type === "trial").length,
    mrr: [...state.values()].reduce((a, b) => a + b, 0),
    customers: state.size,
  };
}

describe("AC-S10-1 / AC-S10-4: contents and reconciliation", () => {
  it("every KPI equals a raw recompute for the week and the previous week; change is the percentage between them", () => {
    const ctx = seedEvents(makeWorkspace(), data);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    const cur = raw(data, "2026-09-28", "2026-10-04");
    const prev = raw(data, "2026-09-21", "2026-09-27");
    expect(payload.week).toMatchObject({ start: "2026-09-28", end: "2026-10-04" });
    expect(payload.prevWeek).toMatchObject({ start: "2026-09-21", end: "2026-09-27" });
    const pct = (c: number, p: number) => (p === 0 ? null : ((c - p) / p) * 100);
    for (const k of ["revenue", "newCustomers", "churned", "trials"] as const) {
      expect(payload.kpis[k].current, `${k} current`).toBe(cur[k]);
      expect(payload.kpis[k].previous, `${k} previous`).toBe(prev[k]);
      const want = pct(cur[k], prev[k]);
      if (want === null) expect(payload.kpis[k].change).toBeNull();
      else expect(payload.kpis[k].change).toBeCloseTo(want, 6);
    }
    expect(cur.revenue).toBe(49_550); // sanity on the fixture itself
    expect(payload.kpis.mrrEndCents).toBe(cur.mrr);
    expect(payload.kpis.customersEnd).toBe(cur.customers);
    const byKey = (k: "product" | "country") => {
      const m = new Map<string, number>();
      for (const e of data) if (e.date >= "2026-09-28" && e.date <= "2026-10-04" && (e.type === "new" || e.type === "renewal")) m.set(e[k], (m.get(e[k]) ?? 0) + e.amountCents);
      return m;
    };
    const prods = byKey("product");
    for (const p of payload.topProducts.filter((x) => !x.isOther)) expect(p.revenueCents, p.name).toBe(prods.get(p.name));
    const ctry = byKey("country");
    expect(payload.topCountries.map((c) => c.code).sort()).toEqual([...ctry.keys()].sort());
    for (const c of payload.topCountries) expect(c.revenueCents, c.code).toBe(ctry.get(c.code));
    expect(payload.topCountries[0].code).toBe("GB"); // 42,000 beats FR 7,550
    expect(payload.forecast).toBeDefined();
  });

  it("a report saves its figures: a kept report is byte-identical on re-trigger; generatedAt is stored", () => {
    const ctx = seedEvents(makeWorkspace(), data);
    const id = generateWeeklyReport(ctx, NOW, "keep")!;
    const before = getReport(ctx, id);
    expect(before.generatedAt).toBe(NOW.getTime());
    expect(generateWeeklyReport(ctx, new Date(NOW.getTime() + 3_600_000), "keep")).toBe(id);
    expect(getReport(ctx, id)).toEqual(before);
  });

  it("Month in review is the Ask Pulse revenue answer for the latest complete month (fixture and demo)", async () => {
    const ctx = seedEvents(makeWorkspace(), data);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    const answer = await ask(ctx, "Why did revenue change this month?", NOW);
    expect(payload.monthInReview).not.toBeNull();
    expect(payload.monthInReview!.label).toBe("September 2026");
    expect(payload.monthInReview!.message).toBe(answer.message);

    const demo = makeWorkspace();
    loadDemoData(demo.ctx, NOW);
    const dctx = { ...demo.ctx, dataVersion: 1 };
    const d = getReport(dctx, generateWeeklyReport(dctx, NOW, "keep")!);
    const dAnswer = await ask(dctx, "Why did revenue decrease this month?", NOW);
    expect(d.payload.monthInReview!.message).toBe(dAnswer.message);
    expect(d.payload.monthInReview!.message).toBe(
      "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.",
    );
  });
});

describe("AC-S10-3: one report per workspace per ISO week", () => {
  it("repeated keep/replace triggers and the scheduler keep exactly one row; replace keeps the id and refreshes generatedAt", () => {
    const ctx = seedEvents(makeWorkspace(), data);
    const id = ensureLatestReport(ctx, NOW)!;
    expect(ensureLatestReport(ctx, NOW)).toBe(id);
    runDueReports(NOW);
    runDueReports(NOW);
    const later = new Date(NOW.getTime() + 60_000);
    expect(generateWeeklyReport(ctx, later, "replace")).toBe(id);
    expect(generateWeeklyReport(ctx, later, "replace")).toBe(id);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(1);
    expect(getReport(ctx, id).generatedAt).toBe(later.getTime());
  });

  it("the database itself refuses a second row for the same (workspace, week)", () => {
    const ctx = seedEvents(makeWorkspace(), data);
    const id = generateWeeklyReport(ctx, NOW, "keep")!;
    const row = rowsOf(ctx.workspaceId)[0];
    expect(() =>
      db.insert(report).values({ workspaceId: ctx.workspaceId, weekStart: row.weekStart, weekEnd: row.weekEnd, generatedAt: NOW, payload: row.payload }).run(),
    ).toThrow(/UNIQUE/i);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(1);
    expect(rowsOf(ctx.workspaceId)[0].id).toBe(id);
  });

  it("true concurrency: four processes with their own connections racing on one file DB create exactly one report", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-race-"));
    const dbFile = path.join(dir, "race.db");
    const env = { ...process.env, DATABASE_URL: dbFile, REPORTS_CRON: "off", ASSISTANT_LLM: "off" };
    const tsx = ["--import", "tsx", "tests/fixtures/race-worker.ts"];
    try {
      const setup = JSON.parse(execFileSync(process.execPath, [...tsx, "setup"], { cwd: ROOT, env, encoding: "utf8" }).trim().split("\n").pop()!);
      const outs = await Promise.all(
        [1, 2, 3, 4].map(
          () =>
            new Promise<string>((resolve, reject) => {
              const p = spawn(process.execPath, [...tsx, "gen", setup.workspaceId, String(setup.dataVersion)], { cwd: ROOT, env });
              let out = "";
              let err = "";
              p.stdout.on("data", (d) => (out += d));
              p.stderr.on("data", (d) => (err += d));
              p.on("close", (code) => (code === 0 ? resolve(out.trim().split("\n").pop()!) : reject(new Error(`worker exit ${code}: ${err}`))));
            }),
        ),
      );
      const check = new Database(dbFile, { readonly: true });
      try {
        const rows = check.prepare("select id from report where workspace_id = ?").all(setup.workspaceId) as { id: string }[];
        expect(rows).toHaveLength(1);
        for (const o of outs) expect(JSON.parse(o)).toEqual([rows[0].id]); // every trigger saw the same id
      } finally {
        check.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("a new week gets its own report; archive is newest first with week range and headline revenue change; other workspaces get their own", () => {
    const ctx = seedEvents(makeWorkspace(), [...data, ev({ date: "2026-10-11", customerId: "G", type: "trial" })]); // D7: Oct 5-11 must be fully covered
    const other = seedEvents(makeWorkspace(), data);
    const ids = [
      generateWeeklyReport(ctx, new Date("2026-10-02T12:00:00Z"), "keep"), // week of Sep 21
      generateWeeklyReport(ctx, NOW, "keep"), // week of Sep 28
      generateWeeklyReport(ctx, new Date("2026-10-12T00:30:00Z"), "keep"), // week of Oct 5
    ];
    expect(new Set(ids).size).toBe(3);
    generateWeeklyReport(other, NOW, "keep");
    const list = listReports(ctx);
    expect(list.map((r) => r.weekStart)).toEqual(["2026-10-05", "2026-09-28", "2026-09-21"]);
    expect(list[1]).toMatchObject({ weekEnd: "2026-10-04" });
    expect(list[1].revenueChange).toBeCloseTo(((49_550 - 10_000) / 10_000) * 100, 6);
    expect(rowsOf(other.workspaceId)).toHaveLength(1);
  });

  it("the week is chosen in the workspace timezone (Sunday night UTC is already Monday in Tokyo)", () => {
    const tokyo = seedEvents(makeWorkspace({ tz: "Asia/Tokyo" }), data);
    const utc = seedEvents(makeWorkspace(), data);
    const t = new Date("2026-10-04T16:00:00Z"); // Sun 16:00 UTC = Mon Oct 5 01:00 Tokyo
    expect(getReport(tokyo, generateWeeklyReport(tokyo, t, "keep")!).weekStart).toBe("2026-09-28");
    expect(getReport(utc, generateWeeklyReport(utc, t, "keep")!).weekStart).toBe("2026-09-21");
    expect(getReport(tokyo, rowsOf(tokyo.workspaceId)[0].id).payload.timezone).toBe("Asia/Tokyo");
  });

  it("D7: data ending mid-week reports the last fully covered week, flagged as chosen by the data end", () => {
    // D7: the week must end on or before min(yesterday, last event date). Here the last event is Wed Sep 30, so under D7 the
    // report would be for Sep 21-27, not Sep 28 - Oct 4. This assertion must change when D7 lands, as must every test above
    // whose fixture ends before the NOW-based week closes (week labels in the reconciliation test, the archive ordering test
    // and the Tokyo test use dated fixtures that end Oct 4, so those stay valid; tests/unit/reports.test.ts fixtures end Oct 2).
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-10", customerId: "A", type: "new" }), ev({ date: "2026-09-30", customerId: "B", type: "new" })]);
    const r = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(r.weekStart).toBe("2026-09-21");
    expect(r.payload.weekChosenByDataEnd).toBe(true);
  });
});

describe("AC-S10-7 / AC-S10-8: quiet weeks and empty workspaces", () => {
  it("a week with no events is saved with noActivity and 'n/a' changes", () => {
    const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-06-01", customerId: "Q", type: "new" }), ev({ date: "2026-09-30", customerId: "R", type: "trial" })]);
    const { payload } = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(payload.noActivity).toBe(true);
    for (const k of ["revenue", "newCustomers", "churned", "trials"] as const) {
      expect(payload.kpis[k].current).toBe(0);
      expect(payload.kpis[k].change).toBeNull();
    }
  });

  it("an empty workspace gets no report from any trigger", () => {
    const { ctx } = makeWorkspace();
    expect(ensureLatestReport(ctx, NOW)).toBeNull();
    expect(generateWeeklyReport(ctx, NOW, "replace")).toBeNull();
    expect(generateReportNow(ctx, NOW)).toEqual({ id: null, reason: "no_data" });
    runDueReports(NOW);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(0);
    expect(listReports(ctx)).toEqual([]);
  });
});

describe("AC-S1-9: tenant isolation of reports", () => {
  it("another workspace's report id is NOT_FOUND; list and generation never cross workspaces", () => {
    const a = seedEvents(makeWorkspace(), data);
    const b = seedEvents(makeWorkspace(), [ev({ date: "2026-09-01", customerId: "Y", type: "trial" }), ev({ date: "2026-09-30", customerId: "Z", type: "new", amountCents: 99_900, country: "JP" }), ev({ date: "2026-10-04", customerId: "Y", type: "trial" })]);
    const aId = generateWeeklyReport(a, NOW, "keep")!;
    const bId = generateWeeklyReport(b, NOW, "keep")!;
    expect(aId).not.toBe(bId);
    for (const id of [aId, "not-a-real-id", ""]) {
      try {
        getReport(b, id);
        expect.unreachable("should throw");
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).code).toBe("NOT_FOUND");
      }
    }
    expect(listReports(a).map((r) => r.id)).toEqual([aId]);
    expect(listReports(b).map((r) => r.id)).toEqual([bId]);
    expect(getReport(b, bId).payload.kpis.revenue.current).toBe(99_900);
    expect(getReport(a, aId).payload.topCountries.some((c) => c.code === "JP")).toBe(false);
    const stamp = getReport(b, bId).generatedAt;
    generateWeeklyReport(a, new Date(NOW.getTime() + 1000), "replace");
    expect(getReport(b, bId).generatedAt).toBe(stamp);
    expect(rowsOf(b.workspaceId)).toHaveLength(1);
  });
});

describe("rate limit on Generate now", () => {
  it("allows 10 per window per workspace, the 11th throws RATE_LIMITED and writes nothing, another workspace is unaffected", () => {
    const a = seedEvents(makeWorkspace(), data);
    const b = seedEvents(makeWorkspace(), data);
    const id = generateReportNow(a, NOW).id!;
    for (let i = 1; i < 10; i++) expect(generateReportNow(a, NOW).id).toBe(id);
    const stamp = getReport(a, id).generatedAt;
    try {
      generateReportNow(a, new Date(NOW.getTime() + 5000));
      expect.unreachable("11th call must be refused");
    } catch (e) {
      expect((e as AppError).code).toBe("RATE_LIMITED");
    }
    expect(getReport(a, id).generatedAt).toBe(stamp);
    expect(generateReportNow(b, NOW).id).not.toBeNull();
    expect(rowsOf(a.workspaceId)).toHaveLength(1);
  });
});

describe("scheduler: off in tests, and its guard", () => {
  const KEY = Symbol.for("pulse.reportScheduler");
  const g = globalThis as Record<symbol, { stop(): void } | undefined>;
  const saved = { cron: process.env.REPORTS_CRON, rt: process.env.NEXT_RUNTIME };
  afterEach(() => {
    g[KEY]?.stop();
    delete g[KEY];
    process.env.REPORTS_CRON = saved.cron;
    if (saved.rt === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = saved.rt;
  });

  it("the test environment has REPORTS_CRON=off and no schedule is running", () => {
    expect(process.env.REPORTS_CRON).toBe("off");
    expect(g[KEY]).toBeUndefined();
  });

  it("instrumentation does not start the scheduler when REPORTS_CRON=off, nor outside the node runtime; it does otherwise", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.REPORTS_CRON = "off";
    await register();
    expect(g[KEY]).toBeUndefined();

    process.env.REPORTS_CRON = "on";
    process.env.NEXT_RUNTIME = "edge";
    await register();
    expect(g[KEY]).toBeUndefined();

    process.env.NEXT_RUNTIME = "nodejs";
    await register();
    expect(g[KEY]).toBeDefined();
    const first = g[KEY];
    await register(); // a second register (hot reload) must not add a schedule
    startReportScheduler();
    expect(g[KEY]).toBe(first);
  });

  it("a failing workspace does not stop the run; the log has only the error name and workspace id", () => {
    const good = seedEvents(makeWorkspace(), data);
    const bad = seedEvents(makeWorkspace(), data);
    // an invalid IANA zone makes todayIn throw for this workspace only
    db.run(`update workspace set timezone = 'Not/AZone' where id = '${bad.workspaceId}'`);
    const logged: unknown[][] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => void logged.push(a);
    try {
      runDueReports(NOW);
    } finally {
      console.error = orig;
    }
    expect(rowsOf(good.workspaceId)).toHaveLength(1);
    const mine = logged.filter((l) => l.includes(bad.workspaceId));
    expect(mine).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toContain("Not/AZone");
  });
});

describe("docs cite only paths that exist", () => {
  const files = ["README.md", "docs/architecture.md", "CLAUDE.md", "AGENTS.md"];
  // Runtime outputs or git-ignored files, documented as such rather than as part of the tree.
  const generated = new Set(["data/pulse.db", "data/e2e.db", ".env.local", ".env*"]);

  function cited(text: string): string[] {
    const out = new Set<string>();
    for (const m of text.matchAll(/`([^`\n]+)`/g)) {
      const tok = m[1].trim().replace(/^@\//, "src/");
      if (/\s|[(){}=<>|,:]/.test(tok)) continue; // commands, code, prose
      if (tok.startsWith("/") || tok.startsWith("http")) continue; // URL routes, not files
      if (!/\/|\.(ts|tsx|md|json|mjs|sql|css|csv|db)$/.test(tok)) continue;
      out.add(tok);
    }
    for (const m of text.matchAll(/\]\(([^)#\s]+)\)/g)) if (!/^(https?:|mailto:)/.test(m[1])) out.add(m[1]);
    for (const m of text.matchAll(/^- ([\w.@/-]+\.(?:md|ts|json))\s*$/gm)) out.add(m[1]); // bare list entries
    // paths written in prose without backticks, with {a,b} brace lists expanded (CLAUDE.md style)
    for (const m of text.matchAll(/\b((?:src|tests|docs|scripts|drizzle)\/[\w./@*-]*(?:\{[\w,.-]+\}[\w./*-]*)*)/g)) {
      const t = m[1].replace(/[.,;:]+$/, "");
      const b = t.match(/^(.*)\{([^}]+)\}(.*)$/);
      for (const alt of b ? b[2].split(",").map((a) => b[1] + a + b[3]) : [t]) out.add(alt);
    }
    return [...out];
  }
  function exists(p: string) {
    if (generated.has(p)) return true;
    const base = p.replace(/\*.*$/, "").replace(/\/$/, ""); // glob: the directory before the first *
    const abs = path.join(ROOT, base || ".");
    if (fs.existsSync(abs) || [".ts", ".tsx"].some((x) => fs.existsSync(abs + x))) return true;
    return !p.includes("/") && sourceFiles().filter((f) => path.basename(f) === p).length === 1; // bare file name: must name exactly one source file
  }
  function sourceFiles(dir = path.join(ROOT, "src")): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? sourceFiles(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  }

  for (const f of files) {
    it(`${f}: every cited file or directory exists`, () => {
      const missing = cited(fs.readFileSync(path.join(ROOT, f), "utf8")).filter((p) => !exists(p));
      expect(missing, `${f} cites paths that do not exist`).toEqual([]);
    });
  }

  it("the checker is not vacuous: architecture and README cite many real paths", () => {
    const n = (f: string) => cited(fs.readFileSync(path.join(ROOT, f), "utf8")).length;
    expect(n("docs/architecture.md")).toBeGreaterThan(30);
    expect(n("README.md")).toBeGreaterThan(3);
  });
});

// ---- D7 (round 2), independent of the builders' fixtures: the report week must be FULLY covered by the data ----
describe("D7: the report week is the latest complete ISO week fully covered by the data", () => {
  const E = (date: string, id = "x", type: Ev["type"] = "new") => ev({ date, customerId: id, type });
  const weekOf = (ctx: ReturnType<typeof seedEvents>, now = NOW) => {
    const id = generateWeeklyReport(ctx, now, "keep");
    return id ? getReport(ctx, id) : null;
  };

  it("data ending mid-week (Wed Sep 30) reports Sep 21-27 with the header-note flag; the partial Sep 28 week is never reported", () => {
    const ctx = seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-09-22", "b"), E("2026-09-29", "c"), E("2026-09-30", "d")]);
    const r = weekOf(ctx)!;
    expect([r.weekStart, r.weekEnd]).toEqual(["2026-09-21", "2026-09-27"]);
    expect(r.payload.prevWeek).toMatchObject({ start: "2026-09-14", end: "2026-09-20" });
    expect(r.payload.weekChosenByDataEnd).toBe(true);
    expect(r.payload.kpis.newCustomers.current).toBe(1); // only b; c and d sit in the uncompared partial week
    expect(rowsOf(ctx.workspaceId).map((x) => x.weekStart)).toEqual(["2026-09-21"]);
    // every trigger agrees
    expect(ensureLatestReportOutcome(ctx, NOW)).toEqual({ id: r.id });
    expect(generateReportNow(ctx, NOW)).toEqual({ id: r.id });
    runDueReports(NOW);
    expect(rowsOf(ctx.workspaceId).map((x) => x.weekStart)).toEqual(["2026-09-21"]);
  });

  it("data ending exactly on a Sunday counts that week and no note is flagged (also when 'today' is the Monday after)", () => {
    const rows = [E("2026-09-01", "a"), E("2026-09-30", "b"), E("2026-10-04", "c")];
    for (const now of [NOW, new Date("2026-10-05T09:00:00Z")]) {
      const r = weekOf(seedEvents(makeWorkspace(), rows), now)!;
      expect([r.weekStart, r.weekEnd]).toEqual(["2026-09-28", "2026-10-04"]);
      expect(r.payload.weekChosenByDataEnd).toBe(false);
    }
  });

  it("data ending on a Saturday does not count the unfinished week", () => {
    const sat = weekOf(seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-10-03", "b")]))!;
    expect(sat.weekStart).toBe("2026-09-21");
    expect(sat.payload.weekChosenByDataEnd).toBe(true);
  });

  it("'yesterday' also bounds the week: events dated after it do not pull the report to an unfinished week", () => {
    const r = weekOf(seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-10-11", "b")]))!; // data to Sun Oct 11, NOW = Fri Oct 9
    expect(r.weekStart).toBe("2026-09-28");
    expect(r.payload.weekChosenByDataEnd).toBe(false);
  });

  it("data shorter than one full covered week gives no report and a typed reason from every trigger", () => {
    const ctx = seedEvents(makeWorkspace(), [E("2026-10-01", "a"), E("2026-10-03", "b")]);
    expect(ensureLatestReportOutcome(ctx, NOW)).toEqual({ id: null, reason: "too_short" });
    expect(generateReportNow(ctx, NOW)).toEqual({ id: null, reason: "too_short" });
    expect(generateWeeklyReport(ctx, NOW, "replace")).toBeNull();
    runDueReports(NOW);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(0);
    expect(listReports(ctx)).toEqual([]);
    // 7 days but not a Monday-Sunday week (Tue Sep 22 - Mon Sep 28): still too short
    const tueMon = seedEvents(makeWorkspace(), [E("2026-09-22", "a"), E("2026-09-28", "b")]);
    expect(ensureLatestReportOutcome(tueMon, NOW)).toEqual({ id: null, reason: "too_short" });
    // exactly one Monday-Sunday week with events on both edges is enough
    const r = weekOf(seedEvents(makeWorkspace(), [E("2026-09-21", "a"), E("2026-09-27", "b")]))!;
    expect([r.weekStart, r.weekEnd]).toEqual(["2026-09-21", "2026-09-27"]);
    expect(r.payload.weekChosenByDataEnd).toBe(true);
    // an empty workspace is a different reason
    expect(ensureLatestReportOutcome(makeWorkspace().ctx, NOW)).toEqual({ id: null, reason: "no_data" });
  });

  it("a quiet week inside the data still gets a report ('No activity this week') with n/a changes", () => {
    // Sep 21-27 is empty, Sep 14-20 has revenue, data ends Wed Sep 30
    const q = weekOf(seedEvents(makeWorkspace(), [E("2026-09-15", "a"), E("2026-09-30", "c")]))!;
    expect(q.weekStart).toBe("2026-09-21");
    expect(q.payload.noActivity).toBe(true);
    expect(q.payload.weekChosenByDataEnd).toBe(true);
    for (const k of ["revenue", "newCustomers", "churned", "trials"] as const) {
      expect(q.payload.kpis[k].current).toBe(0);
      // change is n/a (null) unless the previous week had something to compare with: here revenue and new customers dropped 100%
      expect(q.payload.kpis[k].change).toBe(q.payload.kpis[k].previous > 0 ? -100 : null);
    }
    expect(q.payload.kpis.revenue.previous).toBe(10_000);
    // quiet week after a quiet week: every change is n/a
    const q2 = weekOf(seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-09-30", "c")]))!;
    expect(q2.payload.noActivity).toBe(true);
    for (const k of ["revenue", "newCustomers", "churned", "trials"] as const) expect(q2.payload.kpis[k].change).toBeNull();
    // a quiet week that is also the calendar-latest week: no header note
    const quiet2 = weekOf(seedEvents(makeWorkspace(), [E("2026-09-15", "a"), E("2026-10-04", "z", "trial")]));
    expect(quiet2!.weekStart).toBe("2026-09-28");
  });

  it("a kept report does not hide a newer fully covered week once the data grows (data end is checked before the fast path)", () => {
    const base = [E("2026-09-01", "a"), E("2026-09-30", "b")];
    const w = makeWorkspace();
    expect(weekOf(seedEvents(w, base))!.weekStart).toBe("2026-09-21");
    const ctx2 = seedEvents(w, [...base, E("2026-10-04", "c")]); // data now covers Sep 28 - Oct 4
    expect(ensureLatestReportOutcome(ctx2, NOW)).toMatchObject({ id: expect.any(String) });
    expect(listReports(ctx2).map((r) => r.weekStart)).toEqual(["2026-09-28"]); // a data replace clears the stale Sep 21 report
  });

  it("the workspace timezone decides 'yesterday': Auckland is already on Mon Oct 12 when UTC is still Sun Oct 11", () => {
    const rows = [E("2026-09-01", "a"), E("2026-10-11", "z")];
    const t = new Date("2026-10-11T20:00:00Z"); // Mon 09:00 in Auckland (NZDT, UTC+13)
    const auckland = weekOf(seedEvents(makeWorkspace({ tz: "Pacific/Auckland" }), rows), t)!;
    const utc = weekOf(seedEvents(makeWorkspace(), rows), t)!;
    expect(auckland.weekStart).toBe("2026-10-05");
    expect(utc.weekStart).toBe("2026-09-28");
    expect(auckland.payload.weekChosenByDataEnd).toBe(false);
  });

  it("the scheduler uses the same rule per workspace and skips ones with too little data", () => {
    const mid = seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-09-30", "b")]);
    const sun = seedEvents(makeWorkspace(), [E("2026-09-01", "a"), E("2026-10-04", "b")]);
    const short = seedEvents(makeWorkspace(), [E("2026-10-02", "a")]);
    runDueReports(NOW);
    expect(rowsOf(mid.workspaceId).map((r) => r.weekStart)).toEqual(["2026-09-21"]);
    expect(rowsOf(sun.workspaceId).map((r) => r.weekStart)).toEqual(["2026-09-28"]);
    expect(rowsOf(short.workspaceId)).toHaveLength(0);
  });

  it("Generate now is refused on the demo workspace (FORBIDDEN, nothing written, repeated attempts never reach the rate limit); lazy generation still works", () => {
    const demo = makeWorkspace();
    loadDemoData(demo.ctx, NOW);
    const dctx = { ...demo.ctx, dataVersion: 1, isDemo: true };
    for (let i = 0; i < 12; i++) {
      let err: unknown;
      try {
        generateReportNow(dctx, NOW);
      } catch (e) {
        err = e;
      }
      expect(err, `attempt ${i}`).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("FORBIDDEN");
    }
    expect(rowsOf(dctx.workspaceId)).toHaveLength(0);
    expect(ensureLatestReportOutcome(dctx, NOW)).toMatchObject({ id: expect.any(String) });
    expect(rowsOf(dctx.workspaceId)).toHaveLength(1);
    expect(generateReportNow({ ...dctx, isDemo: false }, NOW)).toMatchObject({ id: expect.any(String) }); // refusal is about the flag, not the data
  });

  it("the demo's newest report is a full Monday-Sunday week inside the anchor month, for several clock dates", () => {
    for (const iso of ["2026-10-09T12:00:00Z", "2026-11-15T12:00:00Z", "2027-01-03T12:00:00Z", "2026-03-02T12:00:00Z"]) {
      const now = new Date(iso);
      const demo = makeWorkspace();
      loadDemoData(demo.ctx, now);
      const dctx = { ...demo.ctx, dataVersion: 1 };
      const r = getReport(dctx, generateWeeklyReport(dctx, now, "keep")!);
      const month = latestCompleteMonth(todayIn("UTC", now));
      expect(r.weekStart.slice(0, 7), iso).toBe(month);
      expect(r.weekEnd.slice(0, 7), iso).toBe(month);
      expect(new Date(`${r.weekStart}T00:00:00Z`).getUTCDay(), iso).toBe(1);
      expect(addDays(r.weekStart, 6), iso).toBe(r.weekEnd);
      // it is the LAST full week in the month: the next Monday-Sunday week does not fit inside it
      expect(addDays(r.weekStart, 13).slice(0, 7), iso).not.toBe(month);
      expect(r.payload.kpis.revenue.previous, iso).toBeGreaterThan(0);
      expect(r.payload.kpis.revenue.change!, iso).toBeGreaterThan(-60); // no partial-week collapse (was -86%)
    }
  });

  it("Month in review still equals the Ask Pulse answer when the data ends mid-week and the report week is earlier", async () => {
    const ctx = seedEvents(makeWorkspace(), data.filter((e) => e.date <= "2026-09-30"));
    const r = getReport(ctx, generateWeeklyReport(ctx, NOW, "keep")!);
    expect(r.payload.weekChosenByDataEnd).toBe(true);
    const answer = await ask(ctx, "Why did revenue change this month?", NOW);
    expect(r.payload.monthInReview!.message).toBe(answer.message);
    expect(r.payload.monthInReview!.label).toBe("September 2026");
  });
});
