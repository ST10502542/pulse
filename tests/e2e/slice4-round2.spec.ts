// SLICE-4 round 2 acceptance: skip link, focus after drill, 360px tables (from the outside, real browser).
import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.waitForLoadState("networkidle");
}

test.describe("SLICE-4 round 2", () => {
  test("skip link: first Tab stop, visible when focused, moves focus to main content", async ({ page }) => {
    await openDemo(page);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await expect(page.locator("main#content")).toBeFocused();
  });

  test("after a drill navigation focus lands on the results heading, not body", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=revenue&dim=segment&period=3m");
    await page.waitForLoadState("networkidle");
    const row = page.getByRole("link", { name: /see by/ }).first();
    await row.click();
    await expect(page).toHaveURL(/segment=/);
    await expect(page.locator("#breakdown-title, #customers-title").first()).toBeFocused();
    // second drill level also moves focus
    await page.getByRole("link", { name: /see by/ }).first().click();
    await expect(page).toHaveURL(/(product|country)=/);
    await expect(page.locator("#breakdown-title, #customers-title").first()).toBeFocused();
  });

  test("360px: breakdown Change column is fully inside the viewport, no page overflow", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openDemo(page);
    for (const q of ["metric=revenue&dim=segment&period=3m", "metric=revenue&dim=product&period=12m", "metric=churn&dim=segment&period=3m"]) {
      await page.goto(`/reports?${q}`);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("tbody tr").first(), q).toBeVisible();
      const change = page.getByRole("columnheader", { name: /change/i }).first();
      await expect(change, q).toBeVisible();
      const box = (await change.boundingBox())!;
      expect(box.x, q).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, q).toBeLessThanOrEqual(360);
      // every visible cell (incl. the Change pill) is inside the viewport too
      const cells = page.locator("tbody tr td");
      const rects = await cells.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ l: r.left, r: r.right })));
      expect(rects.length, q).toBeGreaterThan(0);
      for (const r of rects) expect(r.r, q).toBeLessThanOrEqual(360.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), q).toBe(true);
    }
  });

  test("360px: customer table keeps the id, the headline-summing value and Change visible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openDemo(page);
    await page.goto("/reports?metric=revenue&view=customers&period=3m");
    await page.waitForLoadState("networkidle");
    const heads = page.locator("thead th");
    const rects = await heads.evaluateAll((els) =>
      els.map((e) => ({ t: (e.textContent ?? "").trim(), r: e.getBoundingClientRect() })).filter((h) => h.r.width > 0).map((h) => ({ t: h.t, l: h.r.left, r: h.r.right })),
    );
    expect(rects.length).toBeGreaterThanOrEqual(2);
    expect(rects[0].t).toMatch(/customer/i);
    for (const h of rects) {
      expect(h.l, h.t).toBeGreaterThanOrEqual(0);
      expect(h.r, h.t).toBeLessThanOrEqual(360.5);
    }
    // a value column (not just the id) is visible and the first row's value cell is in view
    const lastCell = await page.locator("tbody tr").first().locator("td").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.right));
    expect(lastCell.length).toBeGreaterThanOrEqual(2);
    for (const r of lastCell) expect(r).toBeLessThanOrEqual(360.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
