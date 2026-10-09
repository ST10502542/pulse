// SLICE-5 acceptance (CSV import + timezone), from the outside: real browser + real HTTP against the running server.
// Fixtures are generated at RUN TIME, relative to today, so nothing here goes stale. Expected figures are recomputed from the
// raw CSV rows below (plain loops, no product code). Each account stays under the 10-requests/15-min import rate limit.
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import Papa from "papaparse";
import path from "node:path";

test.use({ timezoneId: "UTC" }); // signup stores the browser zone; keep the workspace on UTC so "today" is predictable
test.describe.configure({ timeout: 180_000 });

const run = Date.now().toString(36);
const DB = path.join(process.cwd(), "data", "e2e.db");
const H = "date,customer_id,segment,product,country,event_type,amount";

// ---- run-time dates ------------------------------------------------------------------------------------------------------------
const now = new Date();
const todayUtc = now.toISOString().slice(0, 10);
const addM = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const L = addM(todayUtc.slice(0, 7), -1); // latest complete month
const m = (off: number) => addM(L, off);

// ---- raw fixture ---------------------------------------------------------------------------------------------------------------
type Row = { date: string; id: string; seg: string; product: string; cc: string; type: string; amount: string; billing?: string };
const GROWTH = 'Growth, "Pro"';
function fixture(): Row[] {
  const r: Row[] = [];
  const add = (date: string, id: string, seg: string, product: string, cc: string, type: string, amount: string, billing = "monthly") =>
    r.push({ date, id, seg, product, cc, type, amount, billing });
  add(`${m(-7)}-05`, "A-1", "SMB", "Starter", "US", "new", "49.00");
  for (let o = -6; o <= 0; o++) add(`${m(o)}-05`, "A-1", "SMB", "Starter", "US", "renewal", "49.00");
  add(`${m(-6)}-10`, "B-2", "Mid-Market", GROWTH, "GB", "trial", "");
  add(`${m(-5)}-12`, "B-2", "Mid-Market", GROWTH, "GB", "new", "199.00");
  for (let o = -4; o <= -1; o++) add(`${m(o)}-12`, "B-2", "Mid-Market", GROWTH, "GB", "renewal", "199.00");
  add(`${m(0)}-14`, "B-2", "Mid-Market", GROWTH, "GB", "churn", "");
  add(`${m(-3)}-15`, "C-3", "Enterprise", "Düsseldorf Bundle", "DE", "new", "899.00");
  for (let o = -2; o <= 0; o++) add(`${m(o)}-15`, "C-3", "Enterprise", "Düsseldorf Bundle", "DE", "renewal", "899.00");
  add(`${m(-4)}-18`, "=1+1", "Enterprise", "=SUM(A1)", "US", "new", "1200.00", "annual");
  add(`${m(-1)}-03`, "@E5", "SMB", "Plan 2", "JP", "trial", "");
  add(`${m(-1)}-12`, "@E5", "SMB", "Plan 2", "JP", "new", "49.00");
  add(`${m(-1)}-20`, "-ghost", "SMB", "Starter", "US", "churn", ""); // churn with no prior new: a warning, not an error
  return r;
}
const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const toCsv = (rows: Row[]) =>
  `${H},billing\n` + rows.map((x) => [x.date, x.id, x.seg, x.product, x.cc, x.type, x.amount, x.billing ?? "monthly"].map(q).join(",")).join("\n") + "\n";
const cents = (s: string) => Math.round(Number(s || "0") * 100);
const revIn = (rows: Row[], from: string, to: string, pick: (x: Row) => boolean = () => true) =>
  rows.filter((x) => x.date >= from && x.date <= to && pick(x)).reduce((n, x) => n + cents(x.amount), 0);
const monthSum = (rows: Row[], month: string, pick?: (x: Row) => boolean) => revIn(rows, `${month}-01`, `${month}-31`, pick);

// ---- DB peek (read-only facts the UI cannot show, e.g. stored text, data_version, report rows) ----------------------------------
function withDb<T>(fn: (db: Database.Database) => T): T {
  const db = new Database(DB);
  db.pragma("busy_timeout = 5000");
  try {
    return fn(db);
  } finally {
    db.close();
  }
}
const wsOf = (email: string) =>
  withDb((db) => (db.prepare('select m.workspace_id as id from member m join "user" u on u.id = m.user_id where u.email = ?').get(email) as { id: string }).id);
const events = (ws: string) =>
  withDb((db) => db.prepare("select date, customer_id, segment, product, country, type, amount_cents, billing from event where workspace_id = ? order by id").all(ws) as Record<string, unknown>[]);
const version = (ws: string) => withDb((db) => (db.prepare("select data_version v from workspace where id = ?").get(ws) as { v: number }).v);
const reportCount = (ws: string) => withDb((db) => (db.prepare("select count(*) c from report where workspace_id = ?").get(ws) as { c: number }).c);
const tzOf = (ws: string) => withDb((db) => (db.prepare("select timezone t from workspace where id = ?").get(ws) as { t: string }).t);

// ---- app helpers ---------------------------------------------------------------------------------------------------------------
async function signup(page: Page, tag: string) {
  const email = `s5acc-${tag}-${run}@e2e.test`;
  // own rate-limit bucket (the suite as a whole signs up more than the 20-per-IP cap; needs TRUST_PROXY=true in playwright.config.ts)
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.5.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("S5 Tester");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/dashboard/);
  return { email, ws: wsOf(email) };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped JSON; each assertion reads a different shape
type Resp = { status: number; body: any };
async function post(req: APIRequestContext, mode: string, name: string, content: string | Buffer, extra: Record<string, string> = {}): Promise<Resp> {
  const res = await req.post(`/api/import?mode=${mode}`, {
    multipart: { file: { name, mimeType: "text/csv", buffer: typeof content === "string" ? Buffer.from(content) : content }, ...extra },
    timeout: 120_000,
  });
  return { status: res.status(), body: await res.json().catch(() => null) };
}
const fp = (ws: string) => JSON.stringify([events(ws), version(ws)]); // fingerprint: rows + data_version

/** "$1.55M" / "$948" / "$9.40K" -> number of dollars, with the half-unit precision the card displays. */
function figure(text: string) {
  const mm = text.match(/\$([\d,]+(?:\.(\d+))?)([KMB]?)/)!;
  const unit = { "": 1, K: 1e3, M: 1e6, B: 1e9 }[mm[3] as "" | "K" | "M" | "B"];
  return { value: Number(mm[1].replaceAll(",", "")) * unit, tol: (unit / 10 ** (mm[2]?.length ?? 0)) / 2 + 0.005 };
}
const headline = (page: Page) => page.getByLabel("Headline").locator("[data-numeric]").first().innerText();
const dollars = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
const round1 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 10)) / 10;

async function seedViaApi(page: Page, rows: Row[]) {
  const r = await post(page.request, "commit", "seed.csv", toCsv(rows));
  expect(r.status).toBe(200);
}

test.describe("SLICE-5 CSV import + timezone acceptance", () => {
  test("AC-S5-2 / AC-S5-1 / D1: the sample CSV imports as it is; dashboard and drill-down agree with a raw recompute of that file", async ({ page }) => {
    const { ws } = await signup(page, "sample");
    const sampleText = await (await page.request.get("/api/sample-csv")).text();
    const raw = Papa.parse<Record<string, string>>(sampleText, { header: true, skipEmptyLines: true }).data;
    const rows: Row[] = raw.map((x) => ({ date: x.date, id: x.customer_id, seg: x.segment, product: x.product, cc: x.country, type: x.event_type, amount: x.amount, billing: x.billing }));
    expect(rows.length).toBeGreaterThan(50);

    const pre = await post(page.request, "preview", "sample-pulse.csv", sampleText);
    expect(pre.status).toBe(200);
    expect(pre.body.summary.rows).toBe(rows.length);
    expect(pre.body.summary.customers).toBe(new Set(rows.map((x) => x.id)).size);
    expect(pre.body.summary.dateFrom).toBe(rows.map((x) => x.date).sort()[0]);
    expect(pre.body.summary.dateTo).toBe(rows.map((x) => x.date).sort().at(-1));
    expect(pre.body.summary.sample).toHaveLength(10);
    expect(events(ws)).toHaveLength(0); // preview writes nothing

    const done = await post(page.request, "commit", "sample-pulse.csv", sampleText);
    expect(done.status).toBe(200);
    const stored = events(ws);
    expect(stored).toHaveLength(rows.length);
    expect(stored.reduce((n, e) => n + (e.amount_cents as number), 0)).toBe(revIn(rows, "0000", "9999"));
    expect(stored.filter((e) => e.billing === "annual").length).toBe(rows.filter((x) => x.billing === "annual").length);

    // 12-month window = every month of the sample that falls inside it
    const from = `${m(-11)}-01`;
    const to = `${m(0)}-31`;
    const want12 = revIn(rows, from, to);
    await page.goto("/reports?metric=revenue&dim=product&period=12m");
    expect(dollars(await headline(page))).toBe(want12);
    const byProduct = new Map<string, number>();
    for (const x of rows) if (x.date >= from && x.date <= to) byProduct.set(x.product, (byProduct.get(x.product) ?? 0) + cents(x.amount));
    for (const [name, c] of byProduct) {
      if (c === 0) continue;
      const tr = page.getByRole("table").locator("tbody tr", { hasText: name }).first();
      await expect(tr, name).toBeVisible();
      expect(dollars(await tr.locator("td:nth-child(2)").innerText()), name).toBe(c);
    }
    const countryRows = await (async () => {
      await page.goto("/reports?metric=revenue&dim=country&period=12m");
      const sum = (await page.getByRole("table").locator("tbody tr td:nth-child(2)").allInnerTexts()).reduce((n, t) => n + dollars(t), 0);
      return sum;
    })();
    expect(countryRows).toBe(want12);

    // dashboard card (1 month) vs raw
    await page.goto("/dashboard?period=1m");
    const cardText = await page.locator("[aria-label^='Revenue, compared']").innerText();
    const wantL = monthSum(rows, m(0));
    const f = figure(cardText);
    expect(Math.abs(f.value - wantL / 100)).toBeLessThanOrEqual(f.tol);
    if (!rows.some((x) => x.date.startsWith(m(0)))) test.info().annotations.push({ type: "note", description: "shipped sample is stale: no rows in the latest complete month" });
    // the non-ASCII and comma/quote product names render as plain text
    await page.goto("/reports?metric=revenue&dim=product&period=12m");
    await expect(page.getByRole("table")).toContainText('Growth, "Pro"');
    await expect(page.getByRole("table")).toContainText("Düsseldorf Bundle");
  });

  test("AC-S5-2 / AC-S5-7 / D1: import replaces demo data, bumps data_version, deletes weekly reports; dashboard, Ask and drill-down equal the raw recompute", async ({ page }) => {
    const { email, ws } = await signup(page, "replace");
    // start from demo data so there is something to replace
    await page.getByRole("button", { name: "Load demo data" }).first().click();
    await expect(page.locator("[aria-label^='Revenue, compared']")).toBeVisible({ timeout: 60_000 });
    const demoRows = events(ws);
    expect(demoRows.length).toBeGreaterThan(1000);
    withDb((db) =>
      db.prepare("insert into report (id, workspace_id, week_start, week_end, generated_at, payload) values (?,?,?,?,?,?)").run(crypto.randomUUID(), ws, "2026-01-05", "2026-01-11", Date.now(), "{}"),
    );
    expect(reportCount(ws)).toBe(1);
    const v0 = version(ws);

    const rows = fixture();
    const csvText = toCsv(rows);
    const pre = await post(page.request, "preview", "fx.csv", csvText);
    expect(pre.status).toBe(200);
    expect(pre.body.summary).toMatchObject({ rows: rows.length, customers: 5 + 1, dateFrom: `${m(-7)}-05`, dateTo: `${m(0)}-15` });
    expect(pre.body.summary.warnings.churnWithoutCustomer).toBe(1);
    // preview wrote nothing
    expect(events(ws)).toEqual(demoRows);
    expect(version(ws)).toBe(v0);
    expect(reportCount(ws)).toBe(1);

    const done = await post(page.request, "commit", "fx.csv", csvText);
    expect(done.status).toBe(200);
    const stored = events(ws);
    expect(stored).toHaveLength(rows.length); // every old event gone, exactly the new rows present
    expect(version(ws)).toBe(v0 + 1);
    expect(reportCount(ws)).toBe(0);
    // text cells stored verbatim (AC-S5-7), amounts parsed to cents, billing kept (D1)
    const ids = stored.map((e) => e.customer_id);
    expect(ids).toEqual(expect.arrayContaining(["=1+1", "@E5", "-ghost"]));
    expect(stored.map((e) => e.product)).toEqual(expect.arrayContaining(["=SUM(A1)", GROWTH, "Düsseldorf Bundle"]));
    const annual = stored.filter((e) => e.billing === "annual");
    expect(annual).toHaveLength(1);
    expect(annual[0].amount_cents).toBe(120000);
    expect(email).toBeTruthy();

    // ---- dashboard (period 1m) vs raw ----
    await page.goto("/dashboard?period=1m");
    const rev = figure(await page.locator("[aria-label^='Revenue, compared']").innerText());
    const curRev = monthSum(rows, m(0));
    const prevRev = monthSum(rows, m(-1));
    expect(Math.abs(rev.value - curRev / 100)).toBeLessThanOrEqual(rev.tol);
    const wantPct = round1(((curRev - prevRev) / prevRev) * 100);
    expect(await page.locator("[aria-label^='Revenue, compared']").innerText()).toContain(String(Math.abs(wantPct)));
    // MRR at the end of the month: A 49 + C 899 + annual 1200/12 + E 49 (B churned in the month, ghost ignored) = 1097
    const mrr = figure(await page.locator("[aria-label^='MRR, compared']").innerText());
    expect(Math.abs(mrr.value - (49 + 899 + 100 + 49))).toBeLessThanOrEqual(mrr.tol);
    // active customers: A, C, annual customer, E
    expect(await page.locator("[aria-label^='Customers, compared']").innerText()).toMatch(/\b4\b/);
    // old (demo) data is gone and the imported products are ranked
    await expect(page.getByRole("region", { name: "Top products" })).toContainText("Düsseldorf Bundle");
    // 8 months of history: the forecast has enough data (the "needs 6 months" message must not show)
    await expect(page.getByText("Forecast needs at least 6 months of data.")).toHaveCount(0);

    // ---- drill-down: revenue by product, rows and headline equal raw ----
    await page.goto("/reports?metric=revenue&dim=product&period=1m");
    const want = new Map<string, number>();
    for (const x of rows) if (x.date.startsWith(m(0)) && cents(x.amount) > 0) want.set(x.product, (want.get(x.product) ?? 0) + cents(x.amount));
    expect(dollars(await headline(page))).toBe(curRev);
    for (const [name, c] of want) {
      const tr = page.getByRole("table").locator("tbody tr", { hasText: name }).first();
      expect(dollars(await tr.locator("td:nth-child(2)").innerText()), name).toBe(c);
    }
    // injection-looking ids are plain text in the customer table
    await page.goto("/reports?metric=customers&view=customers&period=12m");
    const firstCol = await page.getByRole("table").locator("tbody tr td:first-child").allInnerTexts();
    expect(firstCol.map((t) => t.trim())).toEqual(expect.arrayContaining(["=1+1", "@E5"]));
    await expect(page.getByRole("table").locator("a[href^='=']")).toHaveCount(0);

    // ---- Ask Pulse reads the imported data and matches the dashboard ----
    await page.goto("/dashboard?period=1m");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Ask Pulse" });
    await dialog.getByLabel("Your question").fill("What is revenue this month?");
    await dialog.getByLabel("Your question").press("Enter");
    const art = dialog.getByRole("article");
    await expect(art).toContainText(String(Math.abs(wantPct)));
    await expect(art).toContainText("948");
    await expect(art).not.toContainText("Enterprise Suite"); // nothing from the replaced demo data
  });

  test("AC-S5-3 / AC-S5-4 / AC-S5-6 / D1: whole-file reject with row numbers, billing + amount validation, previous data untouched; header normalisation", async ({ page }) => {
    const { ws } = await signup(page, "validate");
    await seedViaApi(page, fixture().slice(0, 5));
    const before = fp(ws);
    const good = `${m(-1)}-10,OK-1,SMB,Starter,US,new,10.00`;
    const bad = [
      `2026-02-30,C1,SMB,Starter,US,new,10.00`, // row 3: impossible date
      `${m(-1)}-10,C2,Gold,Starter,US,new,10.00`, // 4: unknown segment
      `${m(-1)}-10,C3,SMB,Starter,US,upgrade,10.00`, // 5: unknown event_type
      `${m(-1)}-10,C4,SMB,Starter,USA,new,10.00`, // 6: country not alpha-2
      `${m(-1)}-10,C5,SMB,Starter,US,new,-5`, // 7: negative amount
      `${m(-1)}-10,C6,SMB,Starter,US,trial,5.00`, // 8: non-zero on trial
      `${m(-1)}-10,C7,SMB,Starter,US,churn,5.00`, // 9: non-zero on churn
      `${m(-1)}-10,,SMB,Starter,US,new,10.00`, // 10: empty customer_id
      `${m(-1)}-10,C9,SMB,Starter,US,new,10.00,weekly`, // 11: bad billing (8th column)
      `${m(-1)}-10,C10,SMB,Starter,US,new,10000000.01`, // 12: over the per-row cap
      `${m(-1)}-10,C11,SMB,,US,new,10.00`, // 13: empty product
      `${m(-1)}-10,C12,SMB,Starter,US,new,abc`, // 14: non-numeric amount
      `${m(-1)}-10,C13,SMB,Starter,ZZ,new,10.00`, // 15: ZZ is not an assigned ISO code
    ];
    const file = `${H},billing\n${good},monthly\n` + bad.map((b) => (b.split(",").length === 8 ? b : `${b},monthly`)).join("\n") + "\n";
    const expected: [number, string][] = [[3, "date"], [4, "segment"], [5, "event_type"], [6, "country"], [7, "amount"], [8, "amount"], [9, "amount"], [10, "customer_id"], [11, "billing"], [12, "amount"], [13, "product"], [14, "amount"], [15, "country"]];
    for (const mode of ["commit"]) {
      const r = await post(page.request, mode, "bad.csv", file);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe("VALIDATION");
      expect(r.body.error.message).toContain("Nothing was imported");
      const got = r.body.error.rowErrors as { row: number; column: string; reason: string }[];
      for (const [row, column] of expected) expect(got.some((e) => e.row === row && e.column === column && e.reason), `row ${row} ${column}`).toBeTruthy();
      expect(got.some((e) => e.row === 2)).toBe(false); // the good row is not blamed
      expect(r.body.error.totalErrors).toBeGreaterThanOrEqual(expected.length);
      expect(JSON.stringify(r.body)).not.toMatch(/stack|at \w+ \(|CHECK constraint|sqlite/i);
    }
    expect(fp(ws)).toBe(before); // all-or-nothing: previous data and data_version identical

    // missing column: one row-1 error per missing column
    const miss = await post(page.request, "commit", "m.csv", `date,customer_id,segment,product,country,event_type\n${good.split(",").slice(0, 6).join(",")}\n`);
    expect(miss.status).toBe(400);
    expect(miss.body.error.rowErrors).toEqual(expect.arrayContaining([expect.objectContaining({ row: 1, column: "amount" })]));
    expect(fp(ws)).toBe(before);

    // 60 bad rows: first 50 listed, total count reported
    const many = `${H}\n` + Array.from({ length: 60 }, (_, i) => `${m(-1)}-10,C${i},SMB,Starter,US,new,-1`).join("\n") + "\n";
    const cap = await post(page.request, "commit", "many.csv", many);
    expect(cap.status).toBe(400);
    expect(cap.body.error.rowErrors).toHaveLength(50);
    expect(cap.body.error.totalErrors).toBe(60);
    expect(cap.body.error.rowErrors[0].row).toBe(2);
    expect(fp(ws)).toBe(before);

    // AC-S5-6: header case/whitespace, any order, extra columns, BOM; values canonicalised; optional billing
    const odd =
      "﻿" + ` Amount , EXTRA ,Event_Type,COUNTRY,product,Segment,customer_id,DATE ,Billing\n` +
      `12.50,ignored,NEW,us,Starter,smb,H-1,${m(-1)}-10,ANNUAL\n` +
      `,x,trial,GB,Starter,enterprise,H-2,${m(-1)}-11,\n`;
    const ok = await post(page.request, "preview", "odd.csv", odd);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.summary.rows).toBe(2);
    expect(ok.body.summary.sample[0]).toMatchObject({ segment: "SMB", country: "US", event_type: "new", billing: "annual", customer_id: "H-1" });
    expect(ok.body.summary.sample[1]).toMatchObject({ segment: "Enterprise", event_type: "trial", billing: "monthly" });

    // amount boundary: exactly 10,000,000.00 is allowed
    const edge = await post(page.request, "preview", "edge.csv", `${H}\n${m(-1)}-10,BIG,SMB,Starter,US,new,10000000.00\n`);
    expect(edge.status).toBe(200);
  });

  test("AC-S5-5 / carry-over caps: 150,000 rows ok, 150,001 rejected; 10 MB, non-CSV, empty, header-only and unknown-mode rejections", async ({ page }) => {
    const { ws } = await signup(page, "caps");
    const before = fp(ws);
    const bulk = (n: number) => {
      const d = `${m(-1)}-10`;
      const lines = new Array<string>(n);
      for (let i = 0; i < n; i++) lines[i] = `${d},C${i % 5000},SMB,Starter,US,new,1.00`;
      return `${H}\n${lines.join("\n")}\n`;
    };
    const atCap = await post(page.request, "preview", "cap.csv", bulk(150_000));
    expect(atCap.status, JSON.stringify(atCap.body).slice(0, 300)).toBe(200);
    expect(atCap.body.summary.rows).toBe(150_000);

    const over = await post(page.request, "commit", "over.csv", bulk(150_001));
    expect(over.status).toBe(400);
    expect(over.body.error.message).toBe("Files are limited to 150,000 rows.");
    const way = await post(page.request, "commit", "way-over.csv", bulk(200_001));
    expect(way.status).toBe(400);
    expect(way.body.error.message).toMatch(/limited to 150,000 rows/);

    const big = await post(page.request, "commit", "huge.csv", Buffer.alloc(10 * 1024 * 1024 + 1, "a"));
    expect(big.status).toBe(400);
    expect(big.body.error.message).toBe("CSV files must be between 1 byte and 10 MB.");
    const txt = await post(page.request, "commit", "notes.txt", `${H}\n${m(-1)}-10,C1,SMB,Starter,US,new,1.00\n`);
    expect(txt.status).toBe(400);
    expect(txt.body.error.message).toBe("Upload a .csv file.");
    const zero = await post(page.request, "commit", "zero.csv", Buffer.alloc(0));
    expect(zero.status).toBe(400);
    expect(zero.body.error.message).toBe("CSV files must be between 1 byte and 10 MB.");
    const hdr = await post(page.request, "commit", "hdr.csv", `${H}\n`);
    expect(hdr.status).toBe(400);
    expect(hdr.body.error.message).toBe("The file has no data rows.");
    const bin = await post(page.request, "commit", "bin.csv", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x00]));
    expect(bin.status).toBe(400);
    expect(JSON.stringify(bin.body)).not.toMatch(/stack|TypeError|at \w+ \(/);
    const mode = await post(page.request, "delete", "x.csv", `${H}\n`);
    expect(mode.status).toBe(400);
    expect(fp(ws)).toBe(before); // nothing was written by any of them
    expect(events(ws)).toHaveLength(0);
  });

  test("AC-S5-5 UI: client-side refusals show clear messages and error tables show row numbers with 'and N more'", async ({ page }) => {
    await signup(page, "ui");
    await page.goto("/import");
    const input = page.locator("#import-file");
    await input.setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.alloc(10 * 1024 * 1024 + 1, "a") });
    await expect(page.locator("section[role=alert]")).toContainText("CSV files must be between 1 byte and 10 MB.");
    await input.setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from("x") });
    await expect(page.locator("section[role=alert]")).toContainText("Upload a .csv file.");
    const many = `${H}\n` + Array.from({ length: 60 }, (_, i) => `${m(-1)}-10,C${i},SMB,Starter,US,new,-1`).join("\n") + "\n";
    await input.setInputFiles({ name: "many.csv", mimeType: "text/csv", buffer: Buffer.from(many) });
    const alert = page.getByRole("alert").filter({ hasText: "Nothing was imported" });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("row", { name: /^2\s+amount/ })).toBeVisible();
    await expect(alert).toContainText(/10 more/);
    await expect(page.getByRole("button", { name: "Replace data" })).toHaveCount(0);
    // churn without a customer: accepted, with a warning in the preview
    const ghost = `${H}\n${m(-1)}-10,G1,SMB,Starter,US,churn,\n${m(-1)}-11,G2,SMB,Starter,US,new,5.00\n`;
    await input.setInputFiles({ name: "ghost.csv", mimeType: "text/csv", buffer: Buffer.from(ghost) });
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview).toContainText(/churn/i);
    // empty workspace: nothing to replace, so the button is non-destructive
    await expect(preview.getByRole("button", { name: "Import 2 rows", exact: true })).toBeVisible();
    await expect(preview.getByRole("button", { name: "Replace data" })).toHaveCount(0);
  });

  test("edge: a small import shows the 'not enough data' forecast state (run-time dates)", async ({ page }) => {
    await signup(page, "tiny");
    const tiny: Row[] = [
      { date: `${m(-2)}-03`, id: "T1", seg: "SMB", product: "Starter", cc: "US", type: "new", amount: "49.00" },
      { date: `${m(-2)}-10`, id: "T2", seg: "Mid-Market", product: "Growth", cc: "GB", type: "trial", amount: "" },
      { date: `${m(-1)}-03`, id: "T1", seg: "SMB", product: "Starter", cc: "US", type: "renewal", amount: "49.00" },
      { date: `${m(-1)}-12`, id: "T2", seg: "Mid-Market", product: "Growth", cc: "GB", type: "new", amount: "199.00" },
      { date: `${m(0)}-03`, id: "T1", seg: "SMB", product: "Starter", cc: "US", type: "renewal", amount: "49.00" },
    ];
    await page.goto("/import");
    await page.locator("#import-file").setInputFiles({ name: "tiny.csv", mimeType: "text/csv", buffer: Buffer.from(toCsv(tiny)) });
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview).toContainText("Customers");
    await preview.getByRole("button", { name: "Import 5 rows", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Import", exact: true }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByText("Forecast needs at least 6 months of data.")).toBeVisible();
    // <2 months of comparison would be n/a, but 3 months exist: the revenue card still reflects the file
    const f = figure(await page.locator("[aria-label^='Revenue, compared']").innerText());
    expect(Math.abs(f.value - 49)).toBeLessThanOrEqual(f.tol);
  });

  test("AC-S5-8 + demo: the shared demo workspace is refused on the API and the page, and its data is untouched", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    const demoWs = withDb((db) => (db.prepare("select id from workspace where slug = 'pulse-demo'").get() as { id: string }).id);
    const before = fp(demoWs);
    for (const mode of ["preview", "commit"]) {
      const r = await post(page.request, mode, "x.csv", toCsv(fixture()));
      expect(r.status, mode).toBe(403);
      expect(r.body.error.code).toBe("FORBIDDEN");
    }
    expect(fp(demoWs)).toBe(before);
    await page.goto("/import");
    await expect(page.getByRole("heading", { name: "Import is not available in the demo" })).toBeVisible();
    await expect(page.locator("#import-file")).toHaveCount(0);
  });

  test("security: unauthenticated import is 401; one workspace's import and rate limit never touch another's data", async ({ browser, request }) => {
    const unauth = await post(request, "commit", "x.csv", toCsv(fixture()));
    expect(unauth.status).toBe(401);

    const open = async (b: Browser, tag: string) => {
      const ctx = await b.newContext({ timezoneId: "UTC" });
      const page = await ctx.newPage();
      const acc = await signup(page, tag);
      return { ctx, page, ...acc };
    };
    const a = await open(browser, "iso-a");
    const b = await open(browser, "iso-b");
    try {
      const fa = fixture();
      await seedViaApi(a.page, fa);
      const aBefore = fp(a.ws);
      const bRows: Row[] = [{ date: `${m(-1)}-10`, id: "B-ONLY", seg: "SMB", product: "OnlyB", cc: "US", type: "new", amount: "7.00" }];
      await seedViaApi(b.page, bRows);
      expect(fp(a.ws)).toBe(aBefore); // B's commit did not touch A (rows and data_version)
      expect(events(b.ws)).toHaveLength(1);
      // B's bad file and B's replacement do nothing to A either
      const badB = await post(b.page.request, "commit", "bad.csv", `${H}\n${m(-1)}-10,X,Gold,P,US,new,1\n`);
      expect(badB.status).toBe(400);
      expect(fp(a.ws)).toBe(aBefore);

      // rate limit is per workspace: exhaust B, A is unaffected
      let last = 0;
      for (let i = 0; i < 12 && last !== 429; i++) last = (await post(b.page.request, "preview", "p.csv", toCsv(bRows))).status;
      expect(last).toBe(429);
      const limited = await post(b.page.request, "preview", "p.csv", toCsv(bRows));
      expect(limited.body.error.code).toBe("RATE_LIMITED");
      const aStill = await post(a.page.request, "preview", "p.csv", toCsv(fa));
      expect(aStill.status).toBe(200);

      // dashboards: A shows A's figures, B shows B's
      await a.page.goto("/dashboard?period=1m");
      const fA = figure(await a.page.locator("[aria-label^='Revenue, compared']").innerText());
      expect(Math.abs(fA.value - monthSum(fa, m(0)) / 100)).toBeLessThanOrEqual(fA.tol);
      await b.page.goto("/reports?metric=revenue&dim=product&period=1m");
      await expect(b.page.getByRole("table")).toContainText("OnlyB");
      await expect(b.page.getByRole("table")).not.toContainText("Düsseldorf");
    } finally {
      await a.ctx.close();
      await b.ctx.close();
    }
  });

  test("Q4 timezone: the setting persists across reload and sessions; stored events are not rewritten", async ({ page, browser }) => {
    const { email, ws } = await signup(page, "tz");
    await seedViaApi(page, fixture());
    const rowsBefore = events(ws);
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByLabel("Time zone", { exact: true }).selectOption("Pacific/Kiritimati");
    await page.getByRole("button", { name: "Save time zone" }).click();
    await expect(page.getByText("Time zone updated")).toBeVisible();
    expect(tzOf(ws)).toBe("Pacific/Kiritimati");
    await page.reload();
    await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue("Pacific/Kiritimati");
    expect(events(ws)).toEqual(rowsBefore);
    // a brand-new session (fresh login) sees the same zone
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto("/login");
    await p2.getByLabel("Email").fill(email);
    await p2.getByLabel("Password").fill("password123");
    await p2.getByRole("button", { name: /^(Log in|Sign in)/ }).click();
    await p2.waitForURL(/\/dashboard/);
    await p2.goto("/settings");
    await expect(p2.getByLabel("Time zone", { exact: true })).toHaveValue("Pacific/Kiritimati");
    await ctx2.close();
  });

  test("sample route: public, relative to today (newest month = latest complete month), >= 6 months, imports cleanly", async ({ page, playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL }); // no cookies: the route must be public
    const res = await anon.get("/api/sample-csv");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect(res.headers()["content-disposition"]).toContain("sample-pulse.csv");
    const text = await res.text();
    await anon.dispose();
    expect((await page.request.get("/sample-pulse.csv")).status()).toBe(404); // the stale static file is gone
    const raw = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data;
    const months = [...new Set(raw.map((x) => x.date.slice(0, 7)))].sort();
    expect(months.at(-1)).toBe(L); // newest month is the latest complete month, whatever today is
    expect(months.length).toBeGreaterThanOrEqual(6);
    expect(raw.some((x) => x.billing === "annual")).toBe(true);
    const { ws } = await signup(page, "samplerel");
    const done = await post(page.request, "commit", "sample-pulse.csv", text);
    expect(done.status).toBe(200);
    expect(events(ws)).toHaveLength(raw.length);
    await page.goto("/dashboard?period=1m");
    await expect(page.getByText("Forecast needs at least 6 months of data.")).toHaveCount(0);
    const f = figure(await page.locator("[aria-label^='Revenue, compared']").innerText());
    expect(f.value).toBeGreaterThan(0); // a fresh download is never stale: the latest month carries revenue
  });

  test("error rows are record numbers: a quoted multi-line cell counts as one record", async ({ page }) => {
    await signup(page, "records");
    const file = `${H}\n${m(-1)}-10,OK-1,SMB,"Multi\nLine",US,new,10.00\n${m(-1)}-10,BAD,SMB,Starter,US,new,-1\n`;
    const r = await post(page.request, "preview", "rec.csv", file);
    expect(r.status).toBe(400);
    expect(r.body.error.rowErrors).toEqual([expect.objectContaining({ row: 3, column: "amount" })]); // record 3 (physical line 4)
  });

  test("360px: a non-demo workspace with data has no horizontal scroll on /dashboard", async ({ page }) => {
    await signup(page, "mobile");
    await seedViaApi(page, fixture());
    await page.setViewportSize({ width: 360, height: 800 });
    for (const url of ["/dashboard", "/import"]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      expect(w.sw, url).toBeLessThanOrEqual(w.cw);
    }
  });
});
