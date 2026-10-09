import { expect, test } from "@playwright/test";

const run = Date.now().toString(36);

// The planted story (AC-S3-4): latest complete month vs the month before.
async function expectPlantedStory(page: import("@playwright/test").Page) {
  const revenue = page.getByLabel(/^Revenue, compared/);
  await expect(revenue).toContainText("-8.4%");
  const churn = page.getByLabel(/^Churn, compared/);
  await expect(churn).toContainText(/3\.1%\s*→\s*to\s*4\.8%/);
  await expect(churn).toContainText("+1.7 pts");
}

test.describe("SLICE-1 demo", () => {
  test("AC-S1-8 / AC-S3-4 Open demo shows a populated dashboard with the planted story", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Northwind Cloud" })).toBeVisible();
    await expectPlantedStory(page);
    // shared demo workspace: no data-replacing control
    await expect(page.getByRole("button", { name: "Load demo data" })).toHaveCount(0);
  });

  test("AC-S2-1 Load demo data fills a new workspace; replacing asks first", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Demo Loader");
    await page.getByLabel("Work email").fill(`loader-${run}@e2e.test`);
    await page.getByLabel("Password").fill("password123");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/dashboard/);

    await page.getByRole("button", { name: "Load demo data" }).click();
    await expectPlantedStory(page);

    // data now exists: a confirmation comes before anything is replaced
    await page.getByRole("button", { name: "Load demo data" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("This replaces all data in this workspace");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expectPlantedStory(page);
  });
});
