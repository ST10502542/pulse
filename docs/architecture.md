# Architecture

Pulse is a single Next.js 16 app (App Router, server actions) over one SQLite file. Server code is in `src/server`, UI in `src/app` and `src/components`. Every path below exists in the repository.

## Layers

| Layer | Where | Rule |
|---|---|---|
| Pages | `src/app/(app)/**`, `src/app/(auth)/**` | Server components call a service and pass plain JSON to client components. Filters live in the URL. |
| Actions and routes | `src/server/actions/*.ts`, `src/app/api/**` | Thin. `defineAction` in `src/server/action.ts` checks the session, validates with Zod, and returns `{ok, data}` or `{ok:false, error}`; no raw errors reach the client. |
| Services | `src/server/services/*.ts` | Business logic. Take `ctx` first. Read and write tenant data only through `tenant(ctx)`. |
| Domain | `src/server/domain/*.ts` | Pure: no DB, no clock. Metric definitions, periods, dates, forecast, CSV parsing, report payload. |
| Insights | `src/server/insights/*.ts` | The deterministic Ask Pulse engine. |
| Data | `src/server/db/*.ts`, `drizzle/` | Schema, migrations, the tenant helper, pre-tenant identity lookups. |

## Request context and auth

`src/server/auth.ts` configures Better Auth (email and password). `src/server/context.ts` turns a session into `Ctx = {userId, userName, workspaceId, workspaceName, timezone, dataVersion, isDemo}` via `requireCtx` (actions, routes) and `requirePageCtx` (pages, redirects to `/login`). Each account has exactly one workspace (`member.user_id` is unique). `src/server/client-ip.ts` and `src/server/rate-limit.ts` back the rate limits; the client IP is only trusted from a proxy header when `TRUST_PROXY=true`. Environment is validated in `src/server/env.ts`.

## Tenant isolation

`src/server/db/tenant.ts` is the only sanctioned path to workspace tables (`event`, `report`, `member`). `tenant(ctx)` pre-applies the workspace filter to selects, updates, deletes and upserts, and exposes no raw database. Pre-tenant lookups (user by email, membership, workspace by slug, workspaces for the report job) live in `src/server/db/identity.ts`. `tests/unit/tenant-guard.test.ts` fails if any other file imports the raw database. Foreign ids resolve to NOT_FOUND (`tenant.get`), which pages map to `notFound()`.

## Data model

Defined in `src/server/db/schema.ts` (Better Auth tables in `src/server/db/auth-schema.ts`):

- `workspace`: name, slug, timezone, `data_version` (bumped on every data replacement).
- `member`: links a user to a workspace.
- `event`: one CSV row. `date` is a workspace-local `YYYY-MM-DD` string, `amount_cents` is the amount actually billed, `billing` is `monthly` or `annual`.
- `report`: one weekly snapshot, `payload` JSON frozen at generation, unique on (`workspace_id`, `week_start`).

Migrations are in `drizzle/`, applied by `scripts/migrate.ts`. Timestamps are stored in UTC milliseconds; event dates are local calendar dates and only "today" depends on the timezone (`todayIn` in `src/server/domain/dates.ts`).

## Metrics: one definition

`src/server/domain/metrics.ts` is the only place a metric is defined. `buildLedger` folds a workspace's events into a ledger (per-customer state over time); revenue, MRR, active customers, churn, conversion, acquisitions, top products, country performance and the drill-down `contributions` are functions of the ledger. `src/server/services/data.ts` loads the ledger and caches it per workspace and `data_version` (16 entries, in-process). Replacing data (`replaceEvents`) runs in one synchronous transaction, deletes saved reports, and bumps the version.

Periods come from `src/server/domain/period.ts` (1, 3 or 12 complete months, a named month, or the latest complete Monday-Sunday week; weekly reports pick that week from the data end, see below). `src/server/domain/forecast.ts` produces the 3-month forecast with a band. All displayed percentages go through `src/lib/format.ts`.

Consumers, all calling the same functions:

| Feature | Service | Notes |
|---|---|---|
| Dashboard | `src/server/services/dashboard.ts` | KPIs, sparklines, trend, forecast, top products, countries |
| Drill-down | `src/server/services/breakdown.ts` | Breakdown by dimension and customer list; URL params parsed by `src/lib/report-params.ts` |
| Ask Pulse | `src/server/services/ask.ts` | See below |
| Weekly reports | `src/server/services/reports.ts` | See below |
| Import | `src/server/services/import.ts` | CSV parsing in `src/server/domain/csv.ts`, route in `src/app/api/import/route.ts` |
| Settings | `src/server/services/settings.ts` | Timezone |

## Ask Pulse

`src/server/insights/parse.ts` maps a question to an intent and period with no regex on the question beyond a character-class normaliser. `src/server/insights/answer.ts` builds the answer from the ledger; `src/server/insights/drivers.ts` holds the revenue bridge, an exact per-customer split of the revenue change (new, churned, expansion, contraction, annual billing timing, reactivations) that feeds both the sentence and the "Show the numbers" table. `src/server/insights/guard.ts` checks that every number in a message was produced by the builder. `src/server/insights/ollama.ts` optionally rewords the text via a local model and is accepted only if the number set is identical. The question text is never logged.

## Weekly reports

- `src/server/domain/report-payload.ts` builds the payload from `src/server/domain/metrics.ts` and stays pure; the service passes in the "Month in review" text, which is the Ask Pulse revenue explanation for the latest complete month (`execute` from `src/server/insights/answer.ts`), so the report cannot disagree with the dashboard, Ask or drill-down.
- Week rule: the report covers the latest complete ISO week (workspace timezone) ending on or before min(yesterday, last event date), so a partly covered week is never compared with a full one. Data ending on a Sunday counts that week; data shorter than one full week gives no report (`reason: "too_short"`); the payload flag `weekChosenByDataEnd` is true when the data end, not the calendar, chose the week.
- `src/server/services/reports.ts`: `generateWeeklyReport(ws, now, "keep" | "replace")` upserts on the unique (workspace, week) index, so repeated or concurrent triggers never create a duplicate. An empty workspace or too little data has no report (typed `reason`). `ensureLatestReport` is the lazy path when the Reports page opens; `generateReportNow` (rate limited, exposed by `src/server/actions/reports.ts`) refreshes the latest report and is refused on the demo workspace; `listReports` and `getReport` serve the archive and a single report.
- `src/server/scheduler.ts` runs `runDueReports` hourly (`5 * * * *`) with node-cron so every timezone's Monday is caught. `src/instrumentation.ts` starts it once per process unless `REPORTS_CRON=off`. Tests set it off.
- UI: the weekly report pages call `ensureLatestReport`, `listReports` and `getReport` from server components; print styles live in `src/app/globals.css`.

## Demo data

`src/server/seed/generator.ts` produces deterministic demo events for an anchor month (calibrated so the planted story holds on any anchor; it self-checks), `src/server/seed/demo.ts` creates the demo workspace, and `scripts/seed.ts` runs it. Opening the demo refreshes it when it is older than the latest complete month (`refreshDemoIfStale` in `src/server/services/data.ts`).

## Tests

`tests/unit` (Vitest; one in-memory SQLite per file, set up in `tests/setup.ts`, builders in `tests/helpers.ts`) covers the domain, services, tenant isolation and the planted demo story with an independent recompute. `tests/e2e` (Playwright) covers the browser flows. Typecheck, lint and unit tests must be green before a slice ships.

## Known shortcuts

Per-process ledger cache and report schedule (single instance); the whole workspace ledger in memory (150,000-row import cap). See the README for limitations.
