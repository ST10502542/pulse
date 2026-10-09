// SLICE-4 acceptance, from the outside (real browser, real server). Independent of the builders' slice4-drilldown.spec.ts.
import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
  await expect(page.locator("[aria-label*='compared'] a[href^='/reports']")).toHaveCount(5);
  await page.waitForLoadState("networkidle");
}
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
const num = (s: string) => Number(s.replace(/[^0-9.-]/g, ""));
// the sr-only copy holds the final value (the visible one animates)
const headlineText = (page: Page) => page.getByLabel("Headline").locator("[data-numeric]").first().innerText();

test.describe("SLICE-4 acceptance", () => {
  test("AC-S3-8 / AC-S9-6 / AC-S9-5: every KPI link reaches a working /reports whose headline equals the card", async ({ page }) => {
    await openDemo(page);
    const cards = await page.locator("[aria-label*='compared']").evaluateAll((els) =>
      els.map((e) => ({ label: e.getAttribute("aria-label")!, href: e.querySelector("a")!.getAttribute("href")!, text: (e.querySelector("[data-numeric] .sr-only") ?? e.querySelector("[data-numeric]"))!.textContent!.trim() })),
    );
    expect(cards).toHaveLength(5);
    for (const c of cards) {
      const res = await page.goto(c.href);
      expect(res?.status(), c.href).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
      await expect(page.getByRole("table")).toBeVisible();
      if (/^Conversion/.test(c.label)) continue; // conversion is a rate; its link is the acquisition breakdown
      const h = await headlineText(page);
      if (/^Churn/.test(c.label)) expect(num(h)).toBeCloseTo(num(c.text), 1);
      else if (/^(Revenue|MRR)/.test(c.label)) {
        // the card may show compact money ($1.55M); the drill-down is exact: they must agree at the card's precision
        const m = c.text.match(/([kKmMbB])$/);
        if (!m) expect(cents(h)).toBe(cents(c.text));
        else {
          const unit = { k: 1e3, m: 1e6, b: 1e9 }[m[1].toLowerCase() as "k" | "m" | "b"];
          const decimals = (c.text.match(/\.(\d+)/)?.[1].length ?? 0) + 1;
          expect(Math.abs(cents(h) / 100 - num(c.text) * unit)).toBeLessThanOrEqual((unit / 10 ** (decimals - 1)) / 2 + 1);
        }
      }
      else expect(num(h)).toBe(num(c.text));
    }
  });

  test("AC-S9-1/5: a breakdown's rows add up to its headline for every metric (UI)", async ({ page }) => {
    await openDemo(page);
    for (const metric of ["revenue", "acquisition", "churn", "mrr", "customers"]) {
      await page.goto(`/reports?metric=${metric}&dim=country&period=3m`);
      const rows = await page.getByRole("table").locator("tbody tr td:nth-child(2)").allInnerTexts();
      expect(rows.length, metric).toBeGreaterThan(5);
      const sum = rows.reduce((n, c) => n + (metric === "revenue" || metric === "mrr" ? cents(c) : num(c)), 0);
      const head = metric === "churn" ? (await page.getByLabel("Headline").innerText()).match(/([\d,]+) churned/)![1] : await headlineText(page);
      expect(sum, metric).toBe(metric === "revenue" || metric === "mrr" ? cents(head) : num(head));
    }
  });

  test("AC-S7-2/3 + AC-S9-5: the dashboard's US figure equals the US drill-down headline and its customers", async ({ page }) => {
    await openDemo(page);
    const row = page.getByRole("region", { name: "Country ranking" }).locator("tbody tr", { hasText: "United States" });
    const dashUs = row.locator("td").nth(2);
    const dashText = await dashUs.innerText();
    const dashExact = cents((await dashUs.getAttribute("title"))!);
    await row.getByRole("link", { name: "United States" }).click();
    await expect(page).toHaveURL(/country=US/);
    // the dashboard may show compact money; the drill-down is exact. They must agree to the displayed precision.
    const exact = cents(await headlineText(page));
    const shown = dashText.trim();
    expect(dashExact).toBe(exact);
    expect(shown).toMatch(/\$/);
    // customers view for the same filter: every row is US
    await page.goto("/reports?metric=revenue&view=customers&country=US");
    const countries = await page.getByRole("table").locator("tbody tr td:nth-child(4)").allInnerTexts();
    expect(countries.length).toBeGreaterThan(0);
    expect(new Set(countries.map((c) => c.trim()))).toEqual(new Set(["United States"]));
  });

  test("AC-S9-6: every Ask Pulse driver link resolves", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Ask Pulse" });
    await dialog.getByLabel("Your question").fill("Why did revenue decrease this month?");
    await dialog.getByLabel("Your question").press("Enter");
    await dialog.getByText("Show the numbers").click();
    const hrefs = await dialog.getByRole("table").getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const res = await page.request.get(href); // same session cookies
      expect(res.status(), href).toBe(200);
    }
    await dialog.getByRole("table").getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("AC-S9-3: drilling segment > product > country > customers keeps every step shareable and reloadable", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=revenue&dim=segment");
    await page.getByRole("link", { name: /^Enterprise/ }).click();
    await expect(page).toHaveURL(/dim=product/);
    await page.getByRole("table").locator("tbody a").first().click();
    await expect(page).toHaveURL(/dim=country/);
    await page.getByRole("table").locator("tbody a").first().click();
    await expect(page).toHaveURL(/view=customers/);
    const url = page.url();
    const before = await page.getByRole("table").locator("tbody tr td:first-child").allInnerTexts();
    await page.goto("about:blank");
    await page.goto(url); // "shared link"
    expect(await page.getByRole("table").locator("tbody tr td:first-child").allInnerTexts()).toEqual(before);
    const chips = page.getByRole("list", { name: "Active filters" });
    await expect(chips.getByRole("link", { name: /^Remove filter/ })).toHaveCount(3);
    for (const col of ["Customer", "Segment", "Product", "Country", "MRR", "Status"]) await expect(page.getByRole("columnheader", { name: col })).toBeVisible();
    const segs = await page.getByRole("table").locator("tbody tr td:nth-child(2)").allInnerTexts();
    expect(new Set(segs.map((s) => s.trim()))).toEqual(new Set(["Enterprise"]));
  });

  test("AC-S9-4: customer table sorts by MRR and paginates without overlap", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=customers&view=customers&period=12m&sort=mrr&dir=asc");
    const col = async () => (await page.getByRole("table").locator("tbody tr td:nth-child(5)").allInnerTexts()).map(cents);
    const p1 = await col();
    expect(p1.length).toBe(25);
    expect(p1).toEqual([...p1].sort((a, b) => a - b));
    const ids1 = await page.getByRole("table").locator("tbody tr td:first-child").allInnerTexts();
    await page.goto("/reports?metric=customers&view=customers&period=12m&sort=mrr&dir=asc&page=2");
    const ids2 = await page.getByRole("table").locator("tbody tr td:first-child").allInnerTexts();
    expect(ids2.length).toBeGreaterThan(0);
    expect(ids2.filter((i) => ids1.includes(i))).toEqual([]);
    const p2 = await col();
    expect(p2[0]).toBeGreaterThanOrEqual(p1[p1.length - 1]);
    // out-of-range page clamps instead of erroring
    const res = await page.goto("/reports?metric=customers&view=customers&page=999999");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("table").locator("tbody tr").first()).toBeVisible();
  });

  test("AC-S9-7 / AC-S9-8: empty combination offers Clear filters; hostile URL values are ignored", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?segment=SMB&product=Enterprise%20Suite&country=SG");
    await expect(page.getByText("No data for this combination")).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Clear filters" }).first()).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Clear filters" }).first().click();
    await expect(page.getByRole("table")).toBeVisible();
    for (const q of ["metric=%27%3BDROP%20TABLE%20event%3B--&dim=%3Cscript%3Ealert(1)%3C%2Fscript%3E", "country=%00%00&product=" + "A".repeat(2000), "page=1e999&sort=%5F%5Fproto%5F%5F&dir=%3E", "segment=x&segment=Enterprise&metric=mrr&metric=churn"]) {
      const res = await page.goto("/reports?" + q);
      expect(res?.status(), q).toBeLessThan(400);
      await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    }
  });

  test("security: /reports needs a session; a fresh workspace cannot reach the demo's customers through params", async ({ page, browser }) => {
    // unauthenticated
    const anon = await browser.newContext();
    const ap = await anon.newPage();
    await ap.goto("/reports?view=customers&country=US");
    await expect(ap).toHaveURL(/\/login/);
    await anon.close();

    // a different user with an empty workspace
    const email = `iso-${Date.now()}@e2e.test`;
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Iso Lated");
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/dashboard/);
    for (const q of ["view=customers", "view=customers&country=US&segment=Enterprise&period=12m", "metric=mrr&view=customers&customer=CUS-1&customerId=CUS-1&page=1", "metric=churn&dim=country"]) {
      const res = await page.goto("/reports?" + q);
      expect(res?.status(), q).toBe(200);
      const body = await page.locator("body").innerText();
      expect(body, q).not.toMatch(/CUS-\d+/);
      await expect(page.getByRole("table")).toHaveCount(0); // no data -> no rows of anyone else's data
    }
    // and the dashboard stays empty
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
  });

  test("regression: no React duplicate-key warning on dashboard or reports", async ({ page }) => {
    const bad: string[] = [];
    page.on("console", (m) => {
      if (/same key|unique "key"|duplicate key/i.test(m.text())) bad.push(m.text().slice(0, 300));
    });
    await openDemo(page);
    for (const u of ["/dashboard", "/reports", "/reports?metric=churn&dim=month&period=12m", "/reports?view=customers"]) {
      await page.goto(u);
      await page.waitForLoadState("networkidle");
    }
    expect(bad).toEqual([]);
  });
});
