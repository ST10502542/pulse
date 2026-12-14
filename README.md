# Pulse

An executive analytics dashboard for small and mid-size SaaS founders and execs. Load a CSV of business events (or the built-in demo) and get KPIs with period comparison, a revenue trend with a 3-month forecast, top products, a world map, drill-down reports, a deterministic "Ask Pulse" question box, and a weekly executive report you can print to PDF.

Portfolio MVP. Zero spend: no paid APIs, no keys, no external services. One command to run locally. All data is fictional demo data.

![Pulse dashboard](docs/screenshots/home.png)

## Live demo

https://ldi-pulse.onrender.com

It runs on a free Render instance, so the first load can take up to a minute while it wakes. The demo data resets each time it wakes. Click **Open demo** on the login page.

## Setup

Developed on Node 24 and npm 11 (Node 22.9 or newer should work).

```bash
npm install
npm run setup     # creates data/pulse.db: runs migrations and seeds the demo workspace
npm run dev       # http://localhost:3000
```

Optional: copy `.env.example` to `.env.local` and edit it. Every variable has a working default for local use, except that `BETTER_AUTH_SECRET` must be at least 32 characters in production.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | SQLite file, default `./data/pulse.db` |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Better Auth session signing and base URL |
| `ASSISTANT_LLM`, `OLLAMA_URL`, `OLLAMA_MODEL` | Optional local Ollama rewording of Ask Pulse (off unless a model is set) |
| `REPORTS_CRON` | `on` (default) runs the hourly in-process check that creates missing weekly reports; `off` disables it |
| `TRUST_PROXY` | `true` only behind exactly one reverse proxy that sets `x-forwarded-for` |

Other commands: `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` (Vitest), `npm run test:e2e` (Playwright, port 3140, its own `data/e2e.db`), `npm run db:generate` after a schema change, `npm run db:migrate`, `npm run db:seed`.

## Demo

On the login page click **Open demo** (the account is `demo@pulse.test` / `demo1234`; the password is public by design). The demo workspace is shared, so it is read-only for imports, loading demo data and timezone changes. Ask and weekly reports work there.

The demo data is generated relative to today, so its newest month is always the latest complete month. It plants one story you can find in the app:

- Revenue for the latest month is down 8.4%.
- Enterprise new customers fell from 47 to 39 (-17%).
- Churn rose from 3.1% to 4.8%.

Ask Pulse: press Ctrl+K (Cmd+K on macOS) and ask "Why did revenue decrease this month?". The answer, the dashboard, the drill-down and the weekly report's "Month in review" all show the same numbers because they all call the same metric definitions.

To use your own data, sign up (each account gets one workspace), open **Import**, and upload a CSV. The page documents the columns and links a sample file, generated at `/api/sample-csv` with dates shifted so the newest month is the latest complete month.

## Architecture overview

Next.js 16 (App Router, server actions) with React 19, SQLite via better-sqlite3 and Drizzle, Better Auth for email and password. Details are in [docs/architecture.md](docs/architecture.md).

- **One metric module.** Every metric definition lives only in `src/server/domain/metrics.ts`. The dashboard, drill-down, Ask Pulse and weekly reports call it; nothing re-derives a number. All percentages are formatted by `src/lib/format.ts`.
- **Tenant isolation.** All workspace data is read and written through `tenant(ctx)` in `src/server/db/tenant.ts`; a guard test fails if other code imports the raw database.
- **Ledger.** A workspace's events are folded into an in-memory ledger (cached per workspace and data version) that every metric reads.
- **Ask Pulse.** A deterministic parser and revenue bridge in `src/server/insights`. Every number in an answer is checked by a consistency guard. Ollama, if enabled, may only reword.
- **Weekly reports.** A snapshot of one Monday-Sunday week (the latest complete week fully covered by your data, so it ends on or before the last event date; a workspace whose data ends mid-week reports the week before) is stored in the `report` table, unique per workspace and week. It is created by an hourly in-process schedule, by **Generate now**, or on the first visit to Weekly reports.

## Limitations

- **Ollama rewording guard compares number sets only.** If you enable the optional local model (`ASSISTANT_LLM=auto` and `OLLAMA_MODEL`), a reworded answer is accepted when it contains exactly the same set of numbers as the deterministic one. It could still attach a number to the wrong driver. It is off by default; the deterministic text is always what is tested.
- **Dependency audit.** Plain `npm audit` reports the `braces` advisory GHSA-vfj7-8cjw-p6xm. It comes in only through the shadcn CLI (a dev dependency) and has no upstream fix yet. `npm audit --omit=dev` is the meaningful gate for what ships: `braces` does not appear there. It still lists 4 moderate findings, all one chain: an old `esbuild` (GHSA-67mh-4wv8-2f99, dev-server request exposure) reached through `drizzle-kit`, which is only used by `npm run db:generate` and never ships or runs in the app. The only offered fix is a breaking downgrade of `drizzle-kit`, so it is accepted for now.
- **Single instance.** The ledger cache and the report schedule are in-process. Run one server process. A missed Monday is covered by generating the report on the first visit.
- **Size caps.** Imports are limited to 10 MB, 150,000 rows and $10,000,000.00 per row. The whole workspace ledger is held in memory.
- **Imports replace data.** A commit replaces all events in the workspace and deletes saved weekly reports (they would no longer match the data).
- **Forecast needs history.** At least 6 months of data; under 24 months it is a straight-line fit, from 24 months a seasonal model.

## Zero-spend notes

Everything is free and open source and runs locally: SQLite file database, no hosted services, no analytics or telemetry, no API keys. The map uses the bundled `world-atlas` package. Ollama is optional and local. `.env*` files are gitignored; only `.env.example` with placeholders is committed.

## License

All rights reserved, view only. See [LICENSE](LICENSE).
