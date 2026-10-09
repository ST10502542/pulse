import { expect, test, type Page } from "@playwright/test";

const run = Date.now().toString(36);
const email = `owner-${run}@e2e.test`;
const password = "password123";

async function signup(page: Page, opts: { name?: string; email?: string; password?: string }) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(opts.name ?? "Eve Owner");
  await page.getByLabel("Work email").fill(opts.email ?? email);
  await page.getByLabel("Password").fill(opts.password ?? password);
  await page.getByRole("button", { name: "Create workspace" }).click();
}

async function signIn(page: Page, e: string, p: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(e);
  await page.getByLabel("Password").fill(p);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);
}

test.describe.serial("SLICE-1 auth", () => {
  test("AC-S1-1 / AC-S1-10 signup lands on an empty dashboard with both actions", async ({ page }) => {
    await signup(page, {});
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "No data yet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Load demo data" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Import CSV" })).toHaveAttribute("href", "/import");
  });

  test("AC-S1-7 logout ends the session; /dashboard redirects to /login", async ({ page }) => {
    await signIn(page, email, password);
    await page.waitForURL(/\/dashboard/);
    await logout(page);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("AC-S1-4 valid login lands on the dashboard", async ({ page }) => {
    await signIn(page, email, password);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("AC-S1-4 bad password and unknown email show the same generic error", async ({ page }) => {
    for (const [e, p] of [
      [email, "wrongpassword"],
      [`nobody-${run}@e2e.test`, password],
    ]) {
      await signIn(page, e, p);
      await expect(page.getByText("Invalid email or password")).toBeVisible();
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("AC-S1-2 duplicate email shows the generic message", async ({ page }) => {
    await signup(page, {});
    await expect(page.getByText("Could not create an account with these details.")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("AC-S1-3 short password gives a field-level message", async ({ page }) => {
    await signup(page, { email: `short-${run}@e2e.test`, password: "short" });
    await expect(page.getByText("Password must be at least 8 characters")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("AC-S1-3 invalid email gives a field-level message", async ({ page }) => {
    await signup(page, { email: "not-an-email" });
    await expect(page.locator("#email-error")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("AC-S1-6 signed-out visit to /dashboard redirects to /login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("AC-S1-5 repeated failed logins are rate-limited", async ({ page }) => {
    const target = `lock-${run}@e2e.test`;
    await signup(page, { name: "Lock Test", email: target });
    await page.waitForURL(/\/dashboard/);
    await page.context().clearCookies();
    for (let i = 0; i < 10; i++) await signIn(page, target, `wrong-${i}-password`);
    await signIn(page, target, password);
    await expect(page.getByText(/Too many attempts/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
