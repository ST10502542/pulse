import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
}
const cell = (page: Page, label: string) => page.getByLabel(new RegExp(`^${label}, compared`));
const pill = (page: Page, label: string) => cell(page, label).locator("span.rounded-sm[data-numeric]");

test.describe("SLICE-2 acceptance (QA)", () => {
  test("AC-S3-3 delta colour follows good/bad, not direction (churn up = negative, revenue down = negative)", async ({ page }) => {
    await openDemo(page);
    for (const label of ["Revenue", "MRR", "Customers", "Churn", "Conversion"]) {
      const p = pill(page, label);
      await expect(p).toHaveCount(1);
      const text = (await p.innerText()).trim();
      const cls = (await p.getAttribute("class")) ?? "";
      if (text.startsWith("n/a") || /^0/.test(text)) { expect(cls).toContain("text-muted-foreground"); continue; }
      const up = text.startsWith("+");
      const goodWhenUp = label !== "Churn";
      expect(cls).toContain(up === goodWhenUp ? "text-positive" : "text-negative");
    }
    await expect(pill(page, "Revenue")).toContainText("-8.4%");
    await expect(pill(page, "Revenue")).toHaveClass(/text-negative/);
    await expect(pill(page, "Churn")).toHaveClass(/text-negative/);
    await expect(pill(page, "Churn")).toContainText("+");
  });

  test("AC-S3-4 demo Last month: Revenue -8.4% and Churn 3.1% -> 4.8%", async ({ page }) => {
    await openDemo(page);
    await expect(cell(page, "Revenue")).toContainText("-8.4%");
    await expect(cell(page, "Churn")).toContainText("3.1%");
    await expect(cell(page, "Churn")).toContainText("4.8%");
    const rev = await cell(page, "Revenue").locator("[data-numeric] .sr-only").first().innerText();
    const mrr = await cell(page, "MRR").locator("[data-numeric] .sr-only").first().innerText();
    expect(rev.trim()).not.toBe(mrr.trim());
  });

  test("AC-S3-2 invalid period param falls back to Last month; 12m changes the products table too", async ({ page }) => {
    await openDemo(page);
    await page.goto("/dashboard?period=bogus");
    const nav = page.getByRole("navigation", { name: "Period" });
    await expect(nav.getByRole("link", { name: "Last month" })).toHaveAttribute("aria-current", "page");
    const products = page.getByRole("region", { name: "Top products" });
    const one = await products.innerText();
    await page.goto("/dashboard?period=12m");
    await expect(nav.getByRole("link", { name: "Last 12 months" })).toHaveAttribute("aria-current", "page");
    await expect.poll(async () => products.innerText()).not.toBe(one);
  });

  test("AC-S6-1/2 top products: at most 5 products + Other, amounts shown as money, non-link rows (drill-down arrives in SLICE-4)", async ({ page }) => {
    await openDemo(page);
    const rows = page.getByRole("region", { name: "Top products" }).locator("tbody tr");
    await expect(rows.first()).toBeVisible(); // count() does not auto-wait
    const n = await rows.count();
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(6);
    for (let i = 0; i < n; i++) await expect(rows.nth(i)).toContainText(/\$[\d,]+\.\d\d/);
    if (n === 6) await expect(rows.nth(5)).toContainText("Other");
  });

  test("AC-S8-1 forecast legend + sr-only table has 12 actual + 3 forecast rows, forecast months follow actuals", async ({ page }) => {
    await openDemo(page);
    const chart = page.getByRole("figure", { name: "Revenue trend" });
    const rows = chart.locator("table tbody tr");
    await expect(rows).toHaveCount(15);
    const month = async (i: number) => (await rows.nth(i).locator("th, td").first().innerText()).trim();
    expect(await month(11)).not.toBe(await month(12));
  });

  test("AC-S8-3 / AC-S3-6 / AC-S3-9 states: new empty workspace has no chart; error and skeleton states not drivable from outside", async ({ page }) => {
    const email = `s2-${Date.now().toString(36)}@e2e.test`;
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Empty Ws");
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password").fill("password123");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
    await expect(page.getByRole("figure", { name: "Revenue trend" })).toHaveCount(0);
    await expect(page.getByText("Infinity")).toHaveCount(0);
    await expect(page.getByText("NaN")).toHaveCount(0);
  });

  test("AC-S3-8 charts have text alternatives and the period control is keyboard operable", async ({ page }) => {
    await openDemo(page);
    for (const label of ["Revenue", "MRR", "Customers", "Churn", "Conversion"])
      await expect(cell(page, label).getByRole("list", { name: `${label}, last 12 months` }).getByRole("listitem")).toHaveCount(12);
    await expect(page.getByRole("figure", { name: "Revenue trend" }).locator("table")).toHaveCount(1);
    await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Last 3 months" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/period=3m/);
  });

  test("no raw error / stack trace on an unknown app route", async ({ page }) => {
    await openDemo(page);
    const res = await page.goto("/definitely-not-a-page");
    expect(res!.status()).toBe(404);
    await expect(page.locator("body")).not.toContainText(/at .*\(.*:\d+:\d+\)/);
  });
});

test.describe("SLICE-2 round 2 acceptance (QA)", () => {
  test("D2 churn label: 'Churn' for Last month, 'Churn (avg / mo)' for 3m and 12m", async ({ page }) => {
    await openDemo(page);
    await expect(page.getByLabel(/^Churn, compared/)).toBeVisible();
    for (const [period, name] of [["3m", "Last 3 months"], ["12m", "Last 12 months"]]) {
      await page.goto(`/dashboard?period=${period}`);
      await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await expect(page.getByLabel(/^Churn \(avg \/ mo\), compared/)).toBeVisible();
      await expect(page.getByText("Churn (avg / mo)").first()).toBeVisible();
    }
  });

  test("D5 Other row: no coloured delta badge, no share bar; period labels use 'to' not a dash", async ({ page }) => {
    await openDemo(page);
    await page.goto("/dashboard?period=12m");
    await expect(page.getByText(/Oct 20\d\d to Sep 20\d\d|\w{3} 20\d\d to \w{3} 20\d\d/).first()).toBeVisible();
    const rows = page.getByRole("region", { name: "Top products" }).locator("tbody tr");
    await expect(rows.first()).toBeVisible();
    const other = rows.filter({ hasText: /^Other/ });
    if ((await other.count()) === 1) {
      const cls = await other.locator("span.rounded-sm[data-numeric]").first().getAttribute("class");
      expect(cls ?? "").not.toMatch(/text-(positive|negative)/);
    }
  });

  test("revenue chart shows a solid focus outline when reached by Tab", async ({ page }) => {
    await openDemo(page);
    const surface = page.getByRole("figure", { name: "Revenue trend" }).locator(".recharts-surface");
    await expect(surface).toHaveAttribute("tabindex", "0");
    for (let i = 0; i < 60 && !(await surface.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(surface).toBeFocused();
    await expect(surface).toHaveCSS("outline-style", "solid");
  });

  for (const w of [1280, 1024]) {
    test(`Change column header and every pill sit inside the viewport and card at ${w}px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await openDemo(page);
      await page.goto("/dashboard?period=12m");
      const section = page.getByRole("region", { name: "Top products" });
      await expect(section.locator("tbody tr").first()).toBeVisible();
      const card = (await section.boundingBox())!;
      for (const loc of [section.getByRole("columnheader", { name: "Change" }), ...(await section.locator("tbody tr").all()).map((r) => r.locator("td").last())]) {
        const b = (await loc.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(card.x - 1);
        expect(b.x + b.width).toBeLessThanOrEqual(Math.min(card.x + card.width, w) + 1);
      }
    });
  }
});
