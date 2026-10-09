import { expect, test, type Page } from "@playwright/test";

const run = Date.now().toString(36);
const pw = "password123";

async function signup(page: Page, name: string, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("SLICE-1 acceptance gaps", () => {
  test("AC-S1-9 workspace B's demo data is invisible to workspace A", async ({ browser }) => {
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await signup(a, "Alice A", `iso-a-${run}@e2e.test`);
    await signup(b, "Bob B", `iso-b-${run}@e2e.test`);
    await b.getByRole("button", { name: "Load demo data" }).click();
    await expect(b.getByLabel(/^Revenue, compared/)).toContainText("-8.4%", { timeout: 20_000 }); // dev-server compile + import under load
    await a.reload();
    await expect(a.getByRole("heading", { name: "No data yet" })).toBeVisible();
    await expect(a.getByLabel(/^Revenue, compared/)).toHaveCount(0);
  });

  test("AC-S1-6 signed-out: auth session endpoint yields no session; app pages redirect", async ({ page }) => {
    const res = await page.request.get("/api/auth/get-session");
    const body = await res.text();
    expect(body === "null" || body === "").toBe(true);
    await page.goto("/dashboard?period=3m");
    await expect(page).toHaveURL(/\/login/);
  });

  test("AC-S1-8 / AC-S2-2 demo numbers are stable across reloads and survive a bad period param", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" }); // no KPI count-up mid-read
    await page.goto("/login");
    await page.getByRole("button", { name: "Open demo" }).click();
    await page.waitForURL(/\/dashboard/);
    const card = async () => page.getByLabel(/^Revenue, compared/).evaluate((e) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll("style").forEach((x) => x.remove()); return (c.textContent ?? "").replace(/\s+/g, " ").trim(); }); // textContent: innerText depends on CSS being loaded yet
    await expect(page.getByLabel(/^Revenue, compared/)).toContainText("%");
    const first = await card();
    await page.goto("/dashboard?period=%3Cscript%3E");
    await expect(page.getByLabel(/^Revenue, compared/)).toBeVisible();
    await expect(page.getByLabel(/^Revenue, compared/)).toContainText("%");
    expect(await card()).toBe(first);
    await page.reload();
    await expect(page.getByLabel(/^Revenue, compared/)).toContainText("%");
    expect(await card()).toBe(first);
  });

  test("AC-S1-1 signup with valid input creates nothing extra: second sign-in reaches the same single workspace", async ({ page }) => {
    const e = `one-${run}@e2e.test`;
    await signup(page, "One Ws", e);
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(e);
    await page.getByLabel("Password").fill(pw);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
  });
});
