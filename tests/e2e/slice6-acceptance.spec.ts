// SLICE-6 acceptance from the browser/HTTP side: concurrency through the running app, archive order, print, auth, rate limit.
// Fixtures are relative to the real clock (UTC workspace); expected numbers are recomputed from the CSV rows here.
import { expect, test, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import path from "node:path";

test.use({ timezoneId: "UTC" });
test.describe.configure({ timeout: 120_000 });

const run = Date.now().toString(36);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const dow = new Date().getUTCDay();
const lastSunday = new Date(Date.now() - (dow === 0 ? 7 : dow) * 86_400_000);
const inWeek = (offset: number) => iso(new Date(lastSunday.getTime() - 6 * 86_400_000 + offset * 86_400_000)); // offset 0 = Monday
const inPrevWeek = (offset: number) => iso(new Date(lastSunday.getTime() - 13 * 86_400_000 + offset * 86_400_000));

const H = "date,customer_id,segment,product,country,event_type,amount\n";
const rows = [
  [inPrevWeek(0), "P-1", "SMB", "Starter", "US", "new", "100.00"], // Monday: the previous week is fully covered, so its change % is shown
  [inWeek(1), "W-1", "SMB", "Starter", "US", "new", "200.00"],
  [inWeek(2), "W-2", "SMB", "Growth", "GB", "new", "250.50"],
  [inWeek(6), "W-3", "SMB", "Growth", "GB", "trial", ""], // D7: data must end on that Sunday for the week to count
];
const csv = H + rows.map((r) => r.join(",")).join("\n") + "\n";
const rawRevenue = rows.filter((r) => r[0] >= inWeek(0) && r[5] === "new").reduce((n, r) => n + Number(r[6]), 0); // 450.50
const prevRevenue = 100;
const wantChange = (((rawRevenue - prevRevenue) / prevRevenue) * 100).toFixed(1); // 350.5

const db = () => new Database(path.join(process.cwd(), "data", "e2e.db"));
function reports(email: string) {
  const d = db();
  try {
    return d
      .prepare('select r.id, r.week_start, r.generated_at from report r join member m on m.workspace_id = r.workspace_id join "user" u on u.id = m.user_id where u.email = ? order by r.week_start desc')
      .all(email) as { id: string; week_start: string; generated_at: number }[];
  } finally {
    d.close();
  }
}

async function signup(page: Page, tag: string) {
  const email = `s6a-${tag}-${run}@e2e.test`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("S6 Acceptance");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/dashboard/);
  return email;
}
async function importCsv(page: Page, text = csv) {
  const res = await page.request.post("/api/import?mode=commit", { multipart: { file: { name: "s6a.csv", mimeType: "text/csv", buffer: Buffer.from(text) } } });
  expect(res.status()).toBe(200);
}

test.describe("SLICE-6 acceptance", () => {
  test("AC-S10-2/3: 8 parallel first visits create exactly one report (lazy generation under concurrency)", async ({ page }) => {
    const email = await signup(page, "lazy");
    await importCsv(page);
    expect(reports(email)).toHaveLength(0);
    const rs = await Promise.all(Array.from({ length: 8 }, () => page.request.get("/reports/weekly")));
    for (const r of rs) expect(r.status()).toBe(200);
    expect(reports(email)).toHaveLength(1);
  });

  test("AC-S10-3: two tabs pressing Generate now at the same time leave one report with a fresh timestamp", async ({ page, context }) => {
    const email = await signup(page, "gen");
    await importCsv(page);
    await page.goto("/reports/weekly");
    const [first] = reports(email);
    const page2 = await context.newPage();
    await page2.goto("/reports/weekly");
    await page.waitForTimeout(1100);
    await Promise.all([page.getByRole("button", { name: "Generate now" }).click(), page2.getByRole("button", { name: "Generate now" }).click()]);
    await expect(page.getByText("Report updated")).toBeVisible();
    await expect(page2.getByText("Report updated")).toBeVisible();
    const after = reports(email);
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(first.id);
    expect(after[0].generated_at).toBeGreaterThan(first.generated_at);
    await expect(page.getByRole("region", { name: "Archive" }).getByRole("link")).toHaveCount(1);
  });

  test("AC-S10-1/4/5: report page figures equal the CSV recompute; archive lists newest first with the revenue change", async ({ page }) => {
    const email = await signup(page, "arch");
    await importCsv(page);
    await page.goto("/reports/weekly");
    const [cur] = reports(email);

    // add an older week's report (as a past Monday's job would have): same row shape, earlier week, known change
    const d = db();
    try {
      const row = d.prepare("select * from report where id = ?").get(cur.id) as Record<string, string | number>;
      const payload = JSON.parse(row.payload as string);
      payload.kpis.revenue.change = -12.5;
      const start = new Date(`${row.week_start}T00:00:00Z`);
      d.prepare("insert into report (id, workspace_id, week_start, week_end, generated_at, payload) values (?,?,?,?,?,?)").run(
        `old-${run}`, row.workspace_id, iso(new Date(start.getTime() - 7 * 86_400_000)), iso(new Date(start.getTime() - 1 * 86_400_000)), row.generated_at, JSON.stringify(payload),
      );
    } finally {
      d.close();
    }
    await page.reload();
    const links = page.getByRole("region", { name: "Archive" }).getByRole("link");
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveAttribute("href", `/reports/weekly/${cur.id}`);
    await expect(links.nth(1)).toHaveAttribute("href", `/reports/weekly/old-${run}`);
    await expect(links.nth(0)).toContainText(`+${wantChange}%`.replace(/\.0%$/, "%"));
    await expect(links.nth(1)).toContainText("-12.5%");
    await expect(links.nth(0)).toContainText("Generated");

    await links.nth(0).click();
    await expect(page.getByRole("region", { name: "This week" }).locator(`[title="$${rawRevenue.toFixed(2)}"]`)).toBeVisible();
    await expect(page.getByRole("group", { name: "Customer activity" })).toContainText("New customers2");
    await expect(page.getByRole("group", { name: "Customer activity" })).toContainText("Trials started1");
    await expect(page.getByText(/Generated/).first()).toBeVisible();
  });

  test("AC-S10-6: printed report is chrome-free, fits the page width and stays within a few A4 pages", async ({ page }) => {
    await signup(page, "print");
    await importCsv(page);
    await page.goto("/reports/weekly");
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator('[data-slot="sidebar-container"]')).toBeHidden();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("button", { name: /Print|Generate/ })).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const pdf = await page.pdf({ format: "A4" });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(3);
  });

  test("AC-S10-8 / AC-S1-9: empty workspace shows the empty state; unknown id and logged-out access fail closed", async ({ page, browser }) => {
    const email = await signup(page, "neg");
    await page.goto("/reports/weekly");
    await expect(page.getByRole("heading", { name: "No data to report on yet" })).toBeVisible();
    expect(reports(email)).toHaveLength(0);
    await page.goto("/reports/weekly/does-not-exist");
    await expect(page.getByText("Page not found")).toBeVisible();

    await importCsv(page);
    await page.goto("/reports/weekly");
    const [mine] = reports(email);
    const anon = await browser.newContext({ baseURL: "http://localhost:3140" });
    const ap = await anon.newPage();
    await ap.goto(`/reports/weekly/${mine.id}`);
    await expect(ap).toHaveURL(/\/login/);
    await ap.goto("/reports/weekly");
    await expect(ap).toHaveURL(/\/login/);
    await anon.close();
  });

  test("rate limit: the 11th Generate now in a window is refused with a message and no extra report", async ({ page }) => {
    const email = await signup(page, "rate");
    await importCsv(page);
    await page.goto("/reports/weekly");
    const btn = page.getByRole("button", { name: "Generate now" });
    for (let i = 1; i <= 10; i++) {
      await btn.click();
      await expect(page.getByRole("button", { name: "Generate now" })).toBeEnabled();
    }
    await btn.click();
    await expect(page.getByText(/Too many attempts/)).toBeVisible();
    expect(reports(email)).toHaveLength(1);
  });
});

test.describe("SLICE-6 acceptance: D7 (week fully covered by the data)", () => {
  const open = async (page: Page) => {
    await page.goto("/reports/weekly");
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  };

  test("data ending on a Sunday: that week is reported and the header carries no 'chosen by data end' note", async ({ page }) => {
    const email = await signup(page, "sun");
    await importCsv(page);
    await open(page);
    expect(reports(email)[0].week_start).toBe(inWeek(0));
    await expect(page.getByText("Latest complete week in your data")).toHaveCount(0);
  });

  test("data ending mid-week: the last fully covered week is reported with the header note; no partial week appears", async ({ page }) => {
    const email = await signup(page, "mid");
    const wk = (o: number) => inPrevWeek(o);
    const text = H + [[wk(0), "M-1", "SMB", "Starter", "US", "new", "100.00"], [wk(6), "M-2", "SMB", "Starter", "US", "new", "60.00"], [inWeek(2), "M-3", "SMB", "Starter", "US", "new", "40.00"]].map((r) => r.join(",")).join("\n") + "\n";
    await importCsv(page, text);
    await open(page);
    const rs = reports(email);
    expect(rs).toHaveLength(1);
    expect(rs[0].week_start).toBe(inPrevWeek(0));
    await expect(page.getByText("Latest complete week in your data")).toBeVisible();
    await expect(page.getByRole("region", { name: "This week" }).locator('[title="$160.00"]').first()).toBeVisible(); // M-3 is outside the reported week
  });

  test("less than one full week of data: explanation, no Generate now, no report; adding a full week then produces one", async ({ page }) => {
    const email = await signup(page, "short");
    await importCsv(page, H + [[inWeek(2), "T-1", "SMB", "Starter", "US", "new", "10.00"], [inWeek(4), "T-2", "SMB", "Starter", "US", "new", "10.00"]].map((r) => r.join(",")).join("\n") + "\n");
    await page.goto("/reports/weekly");
    await expect(page.getByText("Pulse needs one full week of data")).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate now" })).toHaveCount(0);
    expect(reports(email)).toHaveLength(0);
    await importCsv(page);
    await page.goto("/reports/weekly");
    await expect(page.getByText("Pulse needs one full week of data")).toHaveCount(0);
    expect(reports(email)).toHaveLength(1);
  });

  test("shared demo: no Generate now (UI), newest report is a full Mon-Sun week inside the anchor month, Month in review equals Ask", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    await page.goto("/reports/weekly");
    await expect(page.getByRole("button", { name: "Generate now" })).toHaveCount(0);
    const d = db();
    let wk: { week_start: string; week_end: string };
    try {
      wk = d.prepare("select r.week_start, r.week_end from report r join workspace w on w.id = r.workspace_id where w.slug = 'pulse-demo' order by r.week_start desc limit 1").get() as typeof wk;
    } finally {
      d.close();
    }
    const now = new Date();
    const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const month = anchor.toISOString().slice(0, 7);
    expect(wk.week_start.slice(0, 7)).toBe(month);
    expect(wk.week_end.slice(0, 7)).toBe(month);
    expect(new Date(`${wk.week_start}T00:00:00Z`).getUTCDay()).toBe(1);
    expect((Date.parse(wk.week_end) - Date.parse(wk.week_start)) / 86_400_000).toBe(6);
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    const mir = await page.getByRole("region", { name: "Month in review" }).innerText();
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Ask Pulse" }).click();
    const dlg = page.getByRole("dialog", { name: "Ask Pulse" });
    await dlg.getByLabel("Your question").fill("Why did revenue decrease this month?");
    await page.keyboard.press("Enter");
    const sentence = mir.split("\n").map((s) => s.trim()).find((s) => /^Revenue (decreased|increased)/.test(s))!;
    expect(sentence).toBeTruthy();
    await expect(dlg.getByText(sentence)).toBeVisible({ timeout: 30_000 });
  });
});
