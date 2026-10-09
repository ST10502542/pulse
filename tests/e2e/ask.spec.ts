import { expect, test, type Page } from "@playwright/test";

const HEADLINE =
  "Revenue decreased 8.4% as churn losses outweighed new-customer revenue: churn increased from 3.1% to 4.8% while enterprise customer acquisition fell 17%.";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.waitForLoadState("networkidle"); // the Ctrl+K listener attaches on hydration
}
const dialog = (page: Page) => page.getByRole("dialog", { name: "Ask Pulse" });
const askBox = (page: Page) => dialog(page).getByLabel("Your question");

test.describe("SLICE-3 Ask Pulse", () => {
  test("AC-S4-1 opens by click and Ctrl+K, shows 4+ suggestions", async ({ page }) => {
    await openDemo(page);
    await page.getByRole("button", { name: "Ask Pulse" }).click();
    await expect(dialog(page)).toBeVisible();
    expect(await dialog(page).getByRole("list", { name: "Suggested questions" }).getByRole("button").count()).toBeGreaterThanOrEqual(4);
    await page.keyboard.press("Control+k");
    await expect(dialog(page)).toBeHidden();
    await page.keyboard.press("Control+k");
    await expect(dialog(page)).toBeVisible();
    await expect(askBox(page)).toBeFocused();
  });

  test("AC-S4-2/5 headline sentence, Show the numbers, drill-down link", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    await askBox(page).fill("Why did revenue decrease this month?");
    await askBox(page).press("Enter");
    await expect(dialog(page).getByText(HEADLINE)).toBeVisible();
    await expect(dialog(page).getByText("Pulse analysis")).toBeVisible();
    await dialog(page).getByText("Show the numbers").click();
    const table = dialog(page).getByRole("table");
    await expect(table).toContainText("Total change");
    await expect(table).toContainText("Enterprise");
    await expect(table.getByRole("columnheader", { name: "Effect" })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Previous" })).toHaveCount(0);
    const link = table.getByRole("link").first();
    await expect(link).toHaveAttribute("href", /^\/reports\?/);
  });

  test("suggestion chip asks immediately", async ({ page }) => {
    await openDemo(page);
    await page.getByRole("button", { name: "Ask Pulse" }).click();
    await dialog(page).getByRole("button", { name: "What is MRR this month?" }).click();
    await expect(dialog(page).getByRole("article")).toContainText("MRR");
  });

  test("AC-S4-7 wrong premise is corrected", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    await askBox(page).fill("Why did revenue increase this month?");
    await askBox(page).press("Enter");
    const a = dialog(page).getByRole("article");
    await expect(a).toContainText("Revenue actually decreased 8.4%");
    await expect(a.getByText("Premise corrected")).toBeVisible();
  });

  test("AC-S4-8 unknown question gets help with suggestions and no numbers table", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    await askBox(page).fill("tell me a joke");
    await askBox(page).press("Enter");
    const a = dialog(page).getByRole("article");
    await expect(a).toContainText("I can answer questions about");
    await expect(a.getByRole("button").first()).toBeVisible();
    await expect(a.getByText("Show the numbers")).toHaveCount(0);
    await expect(a.getByText("Pulse analysis")).toHaveCount(0);
  });

  test("AC-S4-11 input is capped at 500 characters with a counter", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    await askBox(page).fill("a".repeat(600));
    await expect(askBox(page)).toHaveValue("a".repeat(500));
    await expect(dialog(page)).toContainText("500 / 500");
  });

  test("KPI cells are Tab-reachable links to /reports (AC-S3-8)", async ({ page }) => {
    await openDemo(page);
    const strip = page.getByLabel(/^Revenue, compared/);
    const link = strip.getByRole("link");
    await expect(link).toHaveAttribute("href", /^\/reports/);
    await link.focus();
    await expect(link).toBeFocused();
  });

  test("AC-S4-10 empty workspace is told to load demo data", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Empty Tester");
    await page.getByLabel("Work email").fill(`empty-${Date.now()}@example.com`);
    await page.getByLabel("Password").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/dashboard/);
    await page.waitForLoadState("networkidle"); // Ctrl+K listener attaches on hydration
    await page.keyboard.press("Control+k");
    await askBox(page).fill("What is MRR this month?");
    await askBox(page).press("Enter");
    await expect(dialog(page)).toContainText("Load demo data or import a CSV");
  });
});
