// Must run before anything imports the DB: each test file gets a fresh in-memory DB.
process.env.DATABASE_URL = ":memory:";
process.env.ASSISTANT_LLM = "off";
process.env.REPORTS_CRON = "off";
process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-characters-long";

const { db, runMigrations } = await import("@/server/db");
runMigrations(db);

export {};
