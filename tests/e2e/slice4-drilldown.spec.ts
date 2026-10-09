import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open demo" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.waitForLoadState("networkidle");
}
const money = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
const headline = (page: Page) => page.getByLabel("Headline");
const table = (page: Page) => page.getByRole("table");

test.describe("SLICE-4 drill-down", () => {
  test("AC-S9-1/5/6 KPI card opens the matching view and the rows add up to the headline", async ({ page }) => {
    await openDemo(page);
    await page.getByLabel(/^Revenue, compared/).getByRole("link").click();
    await expect(page).toHaveURL(/\/reports/);
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await expect(page.locator("header").getByText("Reports", { exact: true })).toBeVisible();

    await page.goto("/reports?metric=revenue&dim=product&period=3m");
    const cols = table(page).getByRole("columnheader");
    await expect(cols.nth(1)).toHaveText("Revenue");
    await expect(cols.nth(2)).toHaveText("Previous");
    await expect(cols.nth(3)).toHaveText("Change");
    const cells = await table(page).locator("tbody tr td:nth-child(2)").allInnerTexts();
    const total = money(await table(page).locator("tfoot td:nth-child(2)").innerText());
    expect(cells.length).toBeGreaterThan(1);
    expect(cells.reduce((n, c) => n + money(c), 0)).toBe(total);
    expect(money(await headline(page).locator("[data-numeric]").first().innerText())).toBe(total);
  });

  test("AC-S9-3 clicking rows drills segment, product, country, then customers", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=revenue&dim=segment&period=3m");
    await page.getByRole("link", { name: /^Enterprise/ }).click();
    await expect(page).toHaveURL(/segment=Enterprise/);
    await expect(page).toHaveURL(/dim=product/);
    const chips = page.getByRole("list", { name: "Active filters" });
    await expect(chips.getByRole("link", { name: "Remove filter Segment: Enterprise" })).toBeVisible();
    const crumbs = page.getByRole("navigation", { name: "Drill path" });
    await expect(crumbs).toContainText("Segment: Enterprise");
    await expect(crumbs.getByRole("listitem").last()).toHaveAttribute("aria-current", "page");

    // a click on a non-link cell of the row still drills (stretched link)
    const box = (await table(page).locator("tbody tr").first().locator("td:nth-child(3)").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // the link overlay is not inside this cell, so click by coordinates
    await expect(page).toHaveURL(/product=/);
    await expect(page).toHaveURL(/dim=country/);
    await page.getByRole("link", { name: /^United States/ }).click();
    await expect(page).toHaveURL(/view=customers/);
    await expect(page).toHaveURL(/country=US/);

    // lowest level: customers with the required columns
    for (const name of ["Customer", "Segment", "Product", "Country", "MRR", "Status"]) {
      await expect(table(page).getByRole("columnheader", { name })).toBeVisible();
    }
    await expect(table(page).locator("tbody tr").first()).toContainText(/CUS-\d+/);
    await expect(page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Customers" })).toHaveAttribute("aria-current", "page");
  });

  test("AC-S9-4 sorting by header (aria-sort) and customer pagination", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=revenue&dim=segment&period=3m");
    const revenue = table(page).getByRole("columnheader", { name: "Revenue" });
    await expect(revenue).toHaveAttribute("aria-sort", "descending");
    await revenue.getByRole("link").click();
    await expect(page).toHaveURL(/sort=current/);
    await expect(page).toHaveURL(/dir=asc/);
    await expect(table(page).getByRole("columnheader", { name: "Revenue" })).toHaveAttribute("aria-sort", "ascending");
    const vals = (await table(page).locator("tbody tr td:nth-child(2)").allInnerTexts()).map(money);
    expect(vals).toEqual([...vals].sort((a, b) => a - b));

    await page.goto("/reports?metric=revenue&view=customers&period=3m");
    await expect(page.getByText(/showing 1 to 25/)).toBeVisible();
    const first = await table(page).locator("tbody tr td:first-child").first().innerText();
    await page.getByRole("navigation", { name: "Pagination" }).getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByText(/Page 2 of/)).toBeVisible();
    expect(await table(page).locator("tbody tr td:first-child").first().innerText()).not.toBe(first);
    await table(page).getByRole("columnheader", { name: "Customer" }).getByRole("link").click();
    await expect(page).toHaveURL(/sort=customerId/);
    await expect(page).not.toHaveURL(/page=2/);
  });

  test("AC-S9-2 filters live in the URL, chips remove them, and the view survives reload", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=acquisition&dim=product&segment=Enterprise&country=US&period=3m");
    const chips = page.getByRole("list", { name: "Active filters" });
    for (const name of ["Remove filter Segment: Enterprise", "Remove filter Country: United States", "Remove filter Period: Last 3 months"]) {
      await expect(chips.getByRole("link", { name })).toBeVisible();
    }
    await page.reload();
    await expect(chips.getByRole("link", { name: "Remove filter Segment: Enterprise" })).toBeVisible();
    await chips.getByRole("link", { name: "Remove filter Segment: Enterprise" }).click();
    await expect(page).not.toHaveURL(/segment=/);
    await expect(page).toHaveURL(/country=US/);
    await page.getByRole("link", { name: "Clear filters" }).first().click();
    await expect(page).not.toHaveURL(/country=/);

    // controls keep the filters and rewrite the URL
    await page.goto("/reports?segment=Enterprise");
    await page.getByRole("combobox", { name: "Metric" }).selectOption("churn");
    await expect(page).toHaveURL(/metric=churn/);
    await expect(page).toHaveURL(/segment=Enterprise/);
    await page.getByRole("combobox", { name: "Period" }).selectOption("12m");
    await expect(page).toHaveURL(/period=12m/);
    await expect(page.getByRole("combobox", { name: "Period" })).toHaveValue("12m");
  });

  test("churn shows the rate column and a headline rate", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=churn&dim=segment");
    await expect(table(page).getByRole("columnheader", { name: "Churn rate" })).toBeVisible();
    await expect(headline(page)).toContainText("%");
  });

  test("month-end metrics do not claim to add up: no Total row, the last month is the headline", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?metric=mrr&dim=month&period=3m");
    await expect(table(page).locator("tfoot")).toHaveCount(0);
    await expect(page.getByText("month-end position")).toBeVisible();
    const last = await table(page).locator("tbody tr").last().locator("td:nth-child(2)").innerText();
    expect(money(last)).toBe(money(await headline(page).locator("[data-numeric]").first().innerText()));
    // month rows are not links
    await expect(table(page).locator("tbody a")).toHaveCount(0);
  });

  test("AC-S9-7 no data shows an empty state with Clear filters", async ({ page }) => {
    await openDemo(page);
    await page.goto("/reports?segment=SMB&product=Nope");
    await expect(page.getByText("No data for this combination")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Clear filters" }).last().click();
    await expect(page).not.toHaveURL(/product=/);
    await expect(table(page)).toBeVisible();
  });

  test("AC-S9-8 junk parameters fall back to defaults without an error", async ({ page }) => {
    await openDemo(page);
    const res = await page.goto("/reports?metric=zzz&dim=%3Cscript%3E&period=99&country=%3Cx&segment=Nobody&sort=drop&dir=up&page=-5&view=nope");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await expect(table(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Metric" })).toHaveValue("revenue");
    await expect(page.getByRole("list", { name: "Active filters" })).toHaveCount(0);
  });

  test("AC-S6-3 / chart: a product row and the chart link open the drill-down", async ({ page }) => {
    await openDemo(page);
    await page.getByRole("region", { name: "Top products" }).getByRole("link").first().click();
    await expect(page).toHaveURL(/product=/);
    await expect(page).toHaveURL(/dim=country/);
    await page.goBack();
    await page.getByRole("link", { name: "Break down revenue" }).click();
    await expect(page).toHaveURL(/\/reports(\?|$)/);
  });

  test("AC-S9-6 Ask Pulse driver links resolve to a working report", async ({ page }) => {
    await openDemo(page);
    await page.keyboard.press("Control+k");
    const box = page.getByRole("dialog", { name: "Ask Pulse" }).getByLabel("Your question");
    await box.fill("Why did revenue decrease this month?");
    await box.press("Enter");
    await page.getByRole("dialog").getByText("Show the numbers").click();
    await page.getByRole("dialog").getByRole("table").getByRole("link").first().click();
    await expect(page).toHaveURL(/\/reports\?/);
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await expect(table(page)).toBeVisible();
  });
});

test.describe("SLICE-4 geography", () => {
  test("AC-S7-1/2/4 ranked list always shows every country, including ones the map cannot draw", async ({ page }) => {
    await openDemo(page);
    const list = page.getByRole("region", { name: "Country ranking" });
    const rows = list.locator("tbody tr");
    expect(await rows.count()).toBeGreaterThanOrEqual(10);
    await expect(list.getByRole("link", { name: "Singapore" })).toBeVisible();
    await expect(list.locator("tbody tr").first()).toContainText("United States");
    await expect(list.locator("tbody tr").first()).toContainText("%");
    await expect(page.getByText(/Too small to draw on this map.*Singapore/)).toBeVisible();

    const map = page.getByRole("group", { name: "World map of revenue by country" });
    const shapes = map.getByRole("link");
    // one map link per country that has a shape: every country but Singapore
    expect(await shapes.count()).toBe((await rows.count()) - 1);
    await expect(map.getByRole("link", { name: /^Singapore/ })).toHaveCount(0);
    const fills = await shapes.evaluateAll((els) => els.map((e) => getComputedStyle(e).fill));
    expect(new Set(fills).size).toBeGreaterThan(2); // quintile ramp, not one colour
  });

  test("AC-S7-3 hover and keyboard focus show name, revenue and change; click and Enter drill in", async ({ page }) => {
    await openDemo(page);
    const map = page.getByRole("group", { name: "World map of revenue by country" });
    const us = map.getByRole("link", { name: /^United States: \$[\d,]+\.\d\d, [+-]?[\d.]+% vs previous period/ });
    await expect(us).toHaveAttribute("href", /\/reports\?.*country=US/);

    const tip = page.locator("figure", { has: map }).locator("[aria-hidden='true'].shadow-pop");
    await us.focus();
    await expect(tip).toContainText("United States");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/country=US/);
    await expect(page.getByRole("list", { name: "Active filters" }).getByRole("link", { name: "Remove filter Country: United States" })).toBeVisible();
  });

  test("clicking a country in the list opens the drill-down filtered to it", async ({ page }) => {
    await openDemo(page);
    await page.getByRole("region", { name: "Country ranking" }).getByRole("link", { name: "Germany" }).click();
    await expect(page).toHaveURL(/country=DE/);
    await expect(headline(page)).toBeVisible();
  });

  test("no horizontal overflow at 360 on the dashboard and reports", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openDemo(page);
    for (const url of ["/dashboard", "/reports?metric=churn&dim=segment&period=3m", "/reports?view=customers&period=3m"]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, url).toBe(0);
    }
  });
});
