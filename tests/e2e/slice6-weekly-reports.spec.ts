// SLICE-6 weekly reports from the outside. Fixtures are built relative to the real clock (UTC workspace) and the expected
// figures are recomputed here from the raw CSV rows, never from product code.
import { expect, test, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import path from "node:path";

test.use({ timezoneId: "UTC" });
test.describe.configure({ timeout: 120_000 });

const run = Date.now().toString(36);
const HEADLINE =
  "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.";

// latest complete Monday-Sunday week in UTC
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.now() + n * 86_400_000);
const dow = day(0).getUTCDay(); // 0 = Sunday
const lastSunday = day(-(dow === 0 ? 7 : dow));
const weekStart = iso(new Date(lastSunday.getTime() - 6 * 86_400_000));
const inWeek = (offset: number) => iso(new Date(lastSunday.getTime() - 6 * 86_400_000 + offset * 86_400_000));

const H = "date,customer_id,segment,product,country,event_type,amount\n";
const rowsInWeek = [
  // D7: the week counts only when the data starts by its Monday and ends on its Sunday
  [inWeek(0), "W-1", "SMB", "Starter", "US", "new", "100.00"],
  [inWeek(2), "W-2", "SMB", "Starter", "GB", "new", "250.50"],
  [inWeek(6), "W-3", "SMB", "Starter", "GB", "trial", ""],
];
const csv = (rows: string[][]) => H + rows.map((r) => r.join(",")).join("\n") + "\n";
const rawRevenueCents = rowsInWeek.filter((r) => r[5] === "new" || r[5] === "renewal").reduce((n, r) => n + Math.round(Number(r[6]) * 100), 0);

function reportCount(email: string) {
  const db = new Database(path.join(process.cwd(), "data", "e2e.db"));
  try {
    return (db.prepare('select count(*) c from report r join member m on m.workspace_id = r.workspace_id join "user" u on u.id = m.user_id where u.email = ?').get(email) as { c: number }).c;
  } finally {
    db.close();
  }
}

async function signup(page: Page, tag: string) {
  const email = `s6-${tag}-${run}@e2e.test`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.6.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("S6 Tester");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/dashboard/);
  return email;
}
async function importCsv(page: Page, text: string) {
  const res = await page.request.post("/api/import?mode=commit", { multipart: { file: { name: "s6.csv", mimeType: "text/csv", buffer: Buffer.from(text) } } });
  expect(res.status()).toBe(200);
}

test.describe("SLICE-6 weekly reports", () => {
  test("AC-S10-8: an empty workspace gets the empty state and no report", async ({ page }) => {
    const email = await signup(page, "empty");
    await page.goto("/reports/weekly");
    await expect(page.getByRole("heading", { name: "No data to report on yet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate now" })).toHaveCount(0);
    expect(reportCount(email)).toBe(0);
  });

  test("AC-S10-2/3/5: lazy generation, one report per week, Generate now replaces it", async ({ page }) => {
    const email = await signup(page, "once");
    await importCsv(page, csv(rowsInWeek));
    expect(reportCount(email)).toBe(0);

    await page.goto("/reports/weekly"); // lazy: the visit creates it
    const rows = page.getByRole("region", { name: "Archive" }).getByRole("link");
    await expect(rows).toHaveCount(1);
    expect(reportCount(email)).toBe(1);
    await page.reload();
    await expect(rows).toHaveCount(1);

    await page.getByRole("button", { name: "Generate now" }).click();
    await expect(page.getByText("Report updated")).toBeVisible();
    await page.getByRole("button", { name: "Generate now" }).click();
    await expect(rows).toHaveCount(1);
    expect(reportCount(email)).toBe(1);
    await expect(rows.first()).toContainText("Generated");
  });

  test("AC-S10-1/4/6: figures equal a raw recompute; the print view drops the app chrome", async ({ page }) => {
    await signup(page, "values");
    await importCsv(page, csv(rowsInWeek));
    await page.goto("/reports/weekly");
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const thisWeek = page.getByRole("region", { name: "This week" });
    await expect(thisWeek.locator(`[title="$${(rawRevenueCents / 100).toFixed(2)}"]`).first()).toBeVisible(); // $350.50 (headline; the MRR cell happens to match)
    await expect(page.getByRole("group", { name: "Customer activity" })).toContainText("New customers2");
    await expect(page.getByRole("group", { name: "Customer activity" })).toContainText("Trials started1");
    await expect(page.getByRole("group", { name: "Customer activity" })).toContainText("n/a"); // no previous week: change cannot be computed
    await expect(page.getByRole("region", { name: "Top products" })).toContainText("Starter");
    await expect(page.getByRole("region", { name: "Geography" })).toContainText("United Kingdom");
    await expect(page.getByRole("region", { name: "Forecast" })).toBeVisible();

    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: /Print/ })).toBeHidden();
    await expect(page.locator('[data-slot="sidebar-container"]')).toBeHidden();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("D7: less than one full week of data gets the explanation, not a report", async ({ page }) => {
    const email = await signup(page, "short");
    await importCsv(page, csv([[iso(day(-70)), "S-1", "SMB", "Starter", "US", "new", "80.00"]]));
    await page.goto("/reports/weekly");
    await expect(page.getByRole("heading", { name: "Pulse needs one full week of data" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate now" })).toHaveCount(0);
    expect(reportCount(email)).toBe(0);
  });

  test("AC-S10-7 + D7: a quiet week inside the data says so, and the header says why this week", async ({ page }) => {
    const email = await signup(page, "quiet");
    // week A has an event, week B (the report week) is quiet, the data ends mid week C: B is the latest complete week in the data
    const a = iso(new Date(lastSunday.getTime() - 6 * 86_400_000 - 14 * 86_400_000));
    await importCsv(page, csv([[a, "Q-1", "SMB", "Starter", "US", "new", "80.00"], [inWeek(2), "Q-2", "SMB", "Starter", "US", "new", "50.00"]]));
    await page.goto("/reports/weekly");
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await expect(page.getByText("No activity this week.")).toBeVisible();
    await expect(page.getByText("Latest complete week in your data.")).toBeVisible();
    await expect(page.getByText("Weekly report · ")).toBeVisible();
    await expect(page.getByRole("group", { name: "Customer activity" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Top products" })).toContainText("No product revenue this week.");
    expect(reportCount(email)).toBe(1);
  });

  test("AC-S10-1/4 demo: Month in review is the Ask Pulse sentence and agrees with the dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByLabel(/^Revenue, compared/)).toContainText("-8.4%");
    await page.goto("/reports/weekly");
    await expect(page.getByRole("button", { name: "Generate now" })).toHaveCount(0); // refused on the shared demo
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await expect(page.getByRole("region", { name: "Month in review" }).getByText(HEADLINE)).toBeVisible();
    // D7: the newest demo report is a full week inside the data, so no partial-week collapse (was -86.2%) and the week leads the page
    await expect(page.getByRole("region", { name: "This week" })).not.toContainText("-86");
    await expect(page.getByText("Weekly report · ")).toBeVisible();
    const weekY = (await page.getByRole("region", { name: "This week" }).boundingBox())!.y;
    expect((await page.getByRole("region", { name: "Month in review" }).boundingBox())!.y).toBeGreaterThan(weekY);
    await expect(page.locator('[data-slot="sidebar-menu-button"][data-active]')).toHaveText("Weekly reports");
  });

  test("AC-S1-9: another workspace's report URL is a 404", async ({ page, browser }) => {
    await signup(page, "owner");
    await importCsv(page, csv(rowsInWeek));
    await page.goto("/reports/weekly");
    await page.getByRole("region", { name: "Archive" }).getByRole("link").first().click();
    await page.waitForURL(/\/reports\/weekly\/.+/);
    const url = page.url();
    expect(url).toMatch(/\/reports\/weekly\/.+/);

    const other = await browser.newContext({ timezoneId: "UTC", baseURL: "http://localhost:3140" });
    const p2 = await other.newPage();
    await signup(p2, "intruder");
    await p2.goto(url);
    await expect(p2.getByText("Page not found")).toBeVisible();
    await expect(p2.getByText(weekStart)).toHaveCount(0);
    await other.close();
  });
});
