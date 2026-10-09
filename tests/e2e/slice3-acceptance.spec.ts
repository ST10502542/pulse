import { expect, test } from "@playwright/test";

test("AC-S3-8: all five KPI links are reached by pressing Tab, and AC-S3-7 dashboard value equals the Ask answer", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);

  // wait for the streamed dashboard (not the loading skeleton) and for hydration before reading links / pressing keys
  await expect(page.locator("[aria-label*='compared'] a[href^='/reports']")).toHaveCount(5);
  await page.waitForLoadState("networkidle");
  const kpiHrefs = await page.locator("[aria-label*='compared'] a[href^='/reports']").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  expect(kpiHrefs.length).toBe(5);

  const focused = new Set<string>();
  for (let i = 0; i < 40 && focused.size < 5; i++) {
    await page.keyboard.press("Tab");
    const href = await page.evaluate(() => {
      const el = document.activeElement as HTMLAnchorElement | null;
      return el && el.closest("[aria-label*='compared']") ? el.getAttribute("href") : null;
    });
    if (href) focused.add(href);
  }
  expect([...focused].sort()).toEqual([...kpiHrefs].sort());

  // dashboard revenue change vs the Ask answer (same figure, same period)
  const card = await page.locator("[aria-label^='Revenue, compared']").innerText();
  const pct = card.match(/[-+]?\d+(?:\.\d+)?%/)![0].replace(/^[-+]/, "");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Ask Pulse" });
  await dialog.getByLabel("Your question").fill("What is revenue this month?");
  await dialog.getByLabel("Your question").press("Enter");
  await expect(dialog.getByRole("article")).toContainText(pct);
});
