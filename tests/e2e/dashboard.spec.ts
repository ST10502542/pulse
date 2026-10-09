import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
}

const revenueCell = (page: Page) => page.getByLabel(/^Revenue, compared/);
// the count-up span is aria-hidden and mid-animation; the sr-only span always holds the final value
const revenueValue = (page: Page) => revenueCell(page).locator("[data-numeric] .sr-only").first().innerText();

test.describe("SLICE-2 dashboard", () => {
  test("AC-S3-2 period switch updates URL, values and survives reload", async ({ page }) => {
    await openDemo(page);
    const period = page.getByRole("navigation", { name: "Period" });
    await expect(period.getByRole("link", { name: "Last month" })).toHaveAttribute("aria-current", "page");
    await expect(revenueCell(page)).toContainText("-8.4%");
    const before = await revenueValue(page);

    await period.getByRole("link", { name: "Last 3 months" }).click();
    await expect(page).toHaveURL(/period=3m/);
    await expect(period.getByRole("link", { name: "Last 3 months" })).toHaveAttribute("aria-current", "page");
    await expect(revenueCell(page).locator("[data-numeric] .sr-only").first()).not.toHaveText(before);
    const threeMonths = await revenueValue(page);
    await expect(page.getByText(/Top products/).first()).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/period=3m/);
    await expect(period.getByRole("link", { name: "Last 3 months" })).toHaveAttribute("aria-current", "page");
    expect(await revenueValue(page)).toBe(threeMonths);

    await period.getByRole("link", { name: "Last 12 months" }).click();
    await expect(page).toHaveURL(/period=12m/);
  });

  test("AC-S3-1 five KPI cells with sparklines and an sr-only 12 month list", async ({ page }) => {
    await openDemo(page);
    for (const label of ["Revenue", "MRR", "Customers", "Churn", "Conversion"]) {
      const cell = page.getByLabel(new RegExp(`^${label}, compared`));
      await expect(cell).toBeVisible();
      await expect(cell.getByRole("list", { name: `${label}, last 12 months` }).getByRole("listitem")).toHaveCount(12);
      await expect(cell.locator(".recharts-area-curve")).toHaveCount(1);
    }
    // Revenue and MRR differ on the demo (annual plans)
    const rev = await page.getByLabel(/^Revenue, compared/).locator("[data-numeric]").first().innerText();
    const mrr = await page.getByLabel(/^MRR, compared/).locator("[data-numeric]").first().innerText();
    expect(rev).not.toEqual(mrr);
  });

  test("AC-S8-1 / AC-S3-5 / AC-S3-8 revenue chart shows the forecast and has a data table", async ({ page }) => {
    await openDemo(page);
    const chart = page.getByRole("figure", { name: "Revenue trend" });
    await expect(chart).toBeVisible();
    await expect(chart.getByText("Forecast", { exact: true }).first()).toBeVisible();
    await expect(chart.getByText("95% range", { exact: true })).toBeVisible();
    await expect(chart.locator("path.recharts-area-curve").first()).toBeAttached();
    await expect(chart.locator("path.recharts-line-curve")).toHaveAttribute("stroke-dasharray", "4 4");
    // 12 actual + 3 forecast months, readable without the chart
    const rows = chart.locator("table tbody tr");
    await expect(rows).toHaveCount(15);
    await expect(rows.nth(14).locator("td").nth(0)).toHaveText("n/a");
    await expect(rows.nth(14).locator("td").nth(1)).toHaveText(/^\$[\d,]+\.\d\d$/);

    // tooltip on hover shows the month and the exact money
    const box = await chart.locator(".recharts-surface").first().boundingBox();
    await page.mouse.move(box!.x + box!.width * 0.4, box!.y + box!.height * 0.5);
    await expect(chart.getByText(/^Revenue \$[\d,]+\.\d\d$/)).toBeVisible();
  });

  test("AC-S6-1/2 top products table with shares and change", async ({ page }) => {
    await openDemo(page);
    const section = page.getByRole("region", { name: "Top products" });
    const rows = section.locator("tbody tr");
    await expect(rows.first()).toBeVisible();
    const n = await rows.count();
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(6);
    await expect(rows.first()).toContainText(/\d+(\.\d)?% of revenue/);
    await expect(rows.first()).toContainText(/[+-]?\d+(\.\d)?%|n\/a/);
    // every product row links to the drill-down; "Other" (when present) is plain text
    await expect(section.getByRole("link")).toHaveCount(n - (await section.getByText("Other", { exact: true }).count()));
  });

  test("keyboard: Tab reaches the period control and shows a focus ring", async ({ page }) => {
    await openDemo(page);
    const link = page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Last 3 months" });
    await link.focus();
    // switch to keyboard modality so :focus-visible applies
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS("box-shadow", /rgb/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/period=3m/);
    // KPI cells are plain (non-link) until the drill-down ships; when they are links they must be tabbable
    const kpiLinks = page.getByLabel(/^Revenue, compared/).getByRole("link");
    if ((await kpiLinks.count()) > 0) {
      await kpiLinks.first().focus();
      await expect(kpiLinks.first()).toBeFocused();
    }
  });

  test("reduced motion renders final values at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openDemo(page);
    await expect(revenueCell(page).locator("[data-numeric] [aria-hidden]").first()).toHaveText(
      (await revenueCell(page).locator("[data-numeric] .sr-only").first().innerText()).trim(),
    );
  });

  test("responsive: no horizontal overflow at 360px and mobile sheet is 18rem", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openDemo(page);
    await expect(page.getByRole("figure", { name: "Revenue trend" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    const sheet = page.locator("[data-mobile='true']");
    await expect(sheet).toBeVisible();
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.width)).toBe(288);
  });

  for (const period of ["1m", "3m", "12m"]) {
    test(`no horizontal page scroll at 360px (${period})`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openDemo(page);
      await page.goto(`/dashboard?period=${period}`);
      await expect(page.getByRole("region", { name: "Top products" })).toBeVisible();
      const s = await page.evaluate(() => ({ sw: document.scrollingElement!.scrollWidth, cw: document.scrollingElement!.clientWidth }));
      expect(s.sw).toBeLessThanOrEqual(s.cw);
    });
  }

  test("Top products Change column is fully visible at 1280px", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openDemo(page);
    await page.goto("/dashboard?period=12m");
    const section = page.getByRole("region", { name: "Top products" });
    await expect(section).toBeVisible();
    const t = await section.locator("table").evaluate((el) => ({ sw: el.parentElement!.scrollWidth, cw: el.parentElement!.clientWidth }));
    expect(t.sw).toBeLessThanOrEqual(t.cw);
  });
});
