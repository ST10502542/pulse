import { expect, test, type Page } from "@playwright/test";

const run = Date.now().toString(36);
const HEADER = "date,customer_id,segment,product,country,event_type,amount\n";

async function signup(page: Page, tag: string) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Import Tester");
  await page.getByLabel("Work email").fill(`import-${tag}-${run}@e2e.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.getByRole("link", { name: "Import" }).first().click(); // sidebar entry
  await expect(page.getByRole("heading", { level: 1, name: "Import data" })).toBeVisible();
}

const csv = (name: string, text: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
const file = (page: Page) => page.locator("#import-file");

test.describe("SLICE-5 import + settings", () => {
  test("AC-S5-1/2 documents the format, the sample imports, and replace asks first", async ({ page }) => {
    await signup(page, "sample");
    const docs = page.getByRole("region", { name: "File format" });
    await expect(docs.getByRole("cell", { name: "billing", exact: true })).toBeVisible();
    await expect(docs.getByRole("cell", { name: "event_type", exact: true })).toBeVisible();
    const sample = page.getByRole("link", { name: "Download sample CSV" });
    await expect(sample).toHaveAttribute("href", "/api/sample-csv");
    await expect(sample).toHaveAttribute("download", "");

    const text = await (await page.request.get("/api/sample-csv")).text();
    await file(page).setInputFiles(csv("sample-pulse.csv", text));
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByText("Rows", { exact: true })).toBeVisible();
    await expect(preview.getByRole("row")).toHaveCount(11); // header + first 10
    await expect(preview).toContainText("Growth, \"Pro\"");

    // empty workspace: non-destructive wording; nothing is written until confirmed, cancel leaves us on the page
    await expect(preview.getByRole("button", { name: "Replace data" })).toHaveCount(0);
    await preview.getByRole("button", { name: /^Import \d+ rows$/ }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).not.toContainText("permanently deletes");
    await expect(dialog).toContainText("Adds");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/import/);

    await preview.getByRole("button", { name: /^Import \d+ rows$/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Import", exact: true }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByLabel(/^Revenue, compared/)).toBeVisible();

    // now data exists: the same upload is a replace and warns first
    await page.goto("/import");
    await file(page).setInputFiles(csv("sample-pulse.csv", text));
    await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Replace data" }).click();
    const warn = page.getByRole("alertdialog");
    await expect(warn).toContainText("permanently deletes every event");
    await warn.getByRole("button", { name: "Cancel" }).click();
    await expect(warn).toBeHidden();
  });

  test("AC-S5-3/5 bad rows show row, column, reason and import nothing; wrong file types are refused", async ({ page }) => {
    await signup(page, "errors");
    await file(page).setInputFiles(
      csv("bad.csv", `${HEADER}2026-13-01,C1,SMB,Starter,US,new,49.00\n2026-07-02,,Gold,Starter,USA,new,-5\n=SUM(A1),C3,SMB,Starter,US,churn,10\n`),
    );
    const alert = page.getByRole("alert").filter({ hasText: "Nothing was imported" });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("row", { name: /2\s+date/ })).toBeVisible();
    await expect(alert.getByRole("row", { name: /3\s+customer_id\s+Required/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Replace data" })).toHaveCount(0);

    await file(page).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect(page.locator("section[role=alert]")).toContainText("Upload a .csv file.");
    await file(page).setInputFiles(csv("empty.csv", HEADER));
    await expect(page.locator("section[role=alert]")).toContainText("The file has no data rows.");

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
  });

  test("a tiny import shows the not-enough-data forecast state", async ({ page }) => {
    await signup(page, "tiny");
    // run-time dates (tiny-pulse.csv has fixed 2026 dates and would stop being "under 6 months" in 2027): 3 months ending last month
    const mo = (n: number) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
    const tiny = [`${HEADER.trim()}`, `${mo(3)}-03,T001,SMB,Starter,US,new,49.00`, `${mo(3)}-10,T002,Mid-Market,Growth,GB,trial,`, `${mo(2)}-03,T001,SMB,Starter,US,renewal,49.00`, `${mo(2)}-12,T002,Mid-Market,Growth,GB,new,199.00`, `${mo(1)}-03,T001,SMB,Starter,US,renewal,49.00`].join("\n") + "\n";
    await file(page).setInputFiles(csv("tiny.csv", tiny));
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview).toContainText("Customers");
    await preview.getByRole("button", { name: /^Import \d+ rows$/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Import", exact: true }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByText("Forecast needs at least 6 months of data.")).toBeVisible();
  });

  test("settings: timezone saves and persists", async ({ page }) => {
    await signup(page, "tz");
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByLabel("Time zone", { exact: true }).selectOption("Asia/Tokyo");
    await page.getByRole("button", { name: "Save time zone" }).click();
    await expect(page.getByText("Time zone updated")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue("Asia/Tokyo");
  });

  test("AC-S5-8 the shared demo cannot import or change settings", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    await page.goto("/import");
    await expect(page.getByRole("heading", { name: "Import is not available in the demo" })).toBeVisible();
    await expect(file(page)).toHaveCount(0);
    await page.goto("/settings");
    await expect(page.getByLabel("Time zone", { exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save time zone" })).toBeDisabled();
  });

  test("round 3: a page loaded while empty still says Replace data once another tab imported", async ({ page, context }) => {
    await signup(page, "stale");
    const text = await (await page.request.get("/api/sample-csv")).text();
    const tabB = await context.newPage();
    await tabB.goto("/import");
    await tabB.locator("#import-file").setInputFiles(csv("sample-pulse.csv", text));
    await tabB.getByRole("region", { name: "Preview" }).getByRole("button", { name: /^Import \d+ rows$/ }).click();
    // tab A (page) was rendered while the workspace was empty; it must not be reloaded
    await expect(page).toHaveURL(/\/import/);
    await tabB.getByRole("alertdialog").getByRole("button", { name: "Import", exact: true }).click();
    await tabB.waitForURL(/\/dashboard/);

    await file(page).setInputFiles(csv("sample-pulse.csv", text));
    const preview = page.getByRole("region", { name: "Preview" });
    await preview.getByRole("button", { name: "Replace data" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("permanently deletes every event");
  });
});
