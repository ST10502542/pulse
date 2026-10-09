import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export default defineConfig({
  testDir: "tests/e2e",
  // One project per spec file, each with its own x-forwarded-for (the server trusts it: TRUST_PROXY below), so the per-IP caps on
  // demo-login (60 per 15 min) and signup (20 per 15 min) are split per spec and new specs (SLICE-6+) need no config change.
  projects: fs
    .readdirSync(path.join(__dirname, "tests/e2e"))
    .filter((f) => f.endsWith(".spec.ts"))
    .sort()
    .map((f, i) => ({
      name: f.replace(/\.spec\.ts$/, ""),
      testMatch: f,
      use: { ...devices["Desktop Chrome"], extraHTTPHeaders: { "x-forwarded-for": `10.1.0.${i + 1}` } },
    })),
  use: { baseURL: "http://localhost:3140" },
  webServer: {
    command: "npm run setup && npm run dev -- --port 3140",
    url: "http://localhost:3140/login",
    timeout: 180000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: "./data/e2e.db",
      BETTER_AUTH_URL: "http://localhost:3140",
      BETTER_AUTH_SECRET: "e2e-secret-at-least-32-characters-long",
      ASSISTANT_LLM: "off",
      REPORTS_CRON: "off",
      TRUST_PROXY: "true", // lets specs that sign up a lot give each account its own x-forwarded-for (signup is capped at 20 per IP per 15 min)
    },
  },
});
