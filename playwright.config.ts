import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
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
    },
  },
});
