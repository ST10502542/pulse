# CLAUDE.md
<!-- Software Factory rulebook. Keep 100-300 lines. Every time an agent makes a surprising mistake, add the rule that would have prevented it. -->

## Product
Pulse: an executive analytics dashboard for small-to-mid SaaS founders and execs (KPIs, drill-down, geo, forecast, deterministic "Ask Pulse" driver analysis, weekly reports); portfolio MVP, zero spend, one-command local run.

## Stack
Next.js 16.4 (App Router, server actions, Turbopack) + React 19.3 + TypeScript 5
SQLite file (data/pulse.db) via better-sqlite3 ^12.11.1 (pin v12: 13.x needs node-gyp) + Drizzle ORM 0.45 (drizzle-kit migrations)
Better Auth 1.7 (email+password, drizzle adapter, nextCookies); workspace/member are our own tables (one workspace per account)
Tailwind 4 + shadcn/ui (base-nova on @base-ui) + lucide-react + next-themes + sonner
Recharts 3.10 (shadcn chart.tsx), d3-geo + topojson-client + world-atlas (SVG choropleth), papaparse (CSV), node-cron (weekly reports), Zod 4
Ask Pulse: deterministic insights engine (src/server/insights); optional local Ollama via fetch only rewords (ASSISTANT_LLM=auto|off). No paid APIs.
Vitest 5 (unit), Playwright 1.64 (e2e), tsx (scripts)

## Commands
dev: npm run dev
build: npm run build
typecheck: npm run typecheck
lint: npm run lint
test: npm test        (e2e: npm run test:e2e)
migrate: npm run db:migrate   (schema change: npm run db:generate first)
seed: npm run db:seed         (first run: npm install && npm run setup && npm run dev)

## Architecture rules
- Business logic lives in services. API routes stay thin.
- Backend dirs: src/server/**, src/app/api/**, src/instrumentation.ts, scripts/**, drizzle/**, src/lib/**   Frontend dirs: src/app/** (not api), src/components/**, src/hooks/**   Tests: tests/unit/** (vitest), tests/e2e/** (playwright)
- Tenant data only via tenant(ctx) (src/server/db/tenant.ts); raw `@/server/db` imports only in src/server/db/**, auth.ts, context.ts, seed/**, scripts/** (tests/unit/tenant-guard.test.ts).
- Every metric definition lives ONLY in src/server/domain/metrics.ts; dashboard, drill-down, Ask Pulse and weekly reports call it. Never re-derive.
- All displayed percentages go through fmtPct/fmtChange in src/lib/format.ts.
- Event dates are workspace-local YYYY-MM-DD strings; "today" = todayIn(workspace.timezone).
- better-sqlite3 transactions are synchronous: never pass an async callback.
- Reuse existing helpers before writing new ones.
- Every query that touches user data is scoped by user/tenant id.
- Store timestamps in UTC; convert at the edge.

## Do not
- Do not create, read, or commit .env, *.key, *.pem, or secrets.json. Use .env.example with placeholder values.
- Do not add paid services, paid API keys, or anything that needs a credit card. Free, open-source only.
- Do not add a dependency that isn't in the approved spec.
- Do not log secrets, tokens, or raw payment/PII payloads.
- Do not commit directly to main. Do not push or merge: the human does that.
- Do not expose raw errors or stack traces to clients.

## Lessons learned (append-only)
<!-- - YYYY-MM-DD: <rule> (why: <what went wrong>) -->
- 2026-10-09 (from nexusflow): better-sqlite3 is the chosen driver (no libsql fallback); pin to v12 (^12.11.1) because it installs a prebuilt binary via prebuild-install, whereas 13.x runs node-gyp rebuild and needs a C++ toolchain + Python on fresh clones; transactions are synchronous.
- 2026-10-09 (from nexusflow): Better Auth signUpEmail returns a synthetic user (no error) for a duplicate email; always confirm the user row exists before inserting dependent rows.
- 2026-10-09 (from nexusflow): `.env*` is gitignored; `!.env.example` must stay after it. Pre-tenant lookups (user by email, membership) live in src/server/db/identity.ts, not services.
- 2026-10-09 (from nexusflow): tenant(ctx) exposes no raw db. Services use t.select(fields, table, ...conds) (workspace filter pre-applied; chain joins/orderBy), t.insertMany/updateWhere/deleteWhere, and t.transaction((t) => ...) (sync). `unscopedDb` is for src/server/db/** only (guard test fails otherwise); pre-tenant writes go in db/identity.ts.
- 2026-10-09 (from nexusflow): Any join from t.select to another tenant table must also filter that table by workspaceId (the helper only scopes the base table).
- 2026-10-09 (from nexusflow): Vitest files share one SQLite DB per file; filter every table assertion by workspaceId. (why: counts leaked across tests)
- 2026-10-09 (from nexusflow): Metric rules come only from src/server/domain/metrics.ts; dashboard, drill-down, Ask Pulse and weekly reports all reuse them. Never re-derive.
- 2026-10-09 (from nexusflow): Rate limits: reserve the attempt BEFORE awaiting the password check and refund on success (why: check-then-await let parallel bursts bypass the cap). Client IP only via src/server/client-ip.ts (TRUST_PROXY).
- 2026-10-09 (from nexusflow): Regexes on user input (assistant parser) must not nest optional/repeated groups; add a timing test with a 500-char adversarial input. (why: a cleanup regex was exponential)
- 2026-10-09 (from nexusflow): shadcn here is base-nova on @base-ui: use `render={<Link/>}`, not asChild. Don't import non-component exports from a "use client" file into a server component; put constants in a plain module.
- 2026-10-09 (from nexusflow): GET filter forms with defaultValue must be keyed on searchParams, and multiple dialogs need distinct keys. (why: stale filter after Clear; dialog never closed)
- 2026-10-09 (from nexusflow): E2E: while an alertdialog is open the page is aria-hidden; wait for the dialog to close (and poll the server) before asserting a delete. Success toasts fire only after the server confirms.
- 2026-10-09 (from nexusflow): npm 11 blocks install scripts; approvals live in package.json `allowScripts` (`npm install-scripts approve <pkg>`). typecheck runs `next typegen` first.
- 2026-10-09 (from nexusflow): Agents: write multi-line source with the Write/Edit tools, not bash heredocs (apostrophes/backticks broke heredocs repeatedly).
- 2026-10-09 (from nexusflow): Docs agents must cite only paths that exist (verify against a real file listing); an unverified architecture doc invented ~20 files.
- 2026-10-09: Billing is the explicit `event.billing` column (monthly|annual), never a product-name convention. Annual: revenue = amount billed, MRR = amount/12, active 12 months.
- 2026-10-09: Ask Pulse honesty: the sentence and the "Show the numbers" table come from ONE billed-revenue bridge (src/server/insights/drivers.ts) whose rows sum to the total to the cent; never name a driver whose row contradicts the sentence. Every number in a message is registered via collector().t() so the guard can check it.
- 2026-10-09: Demo data is calibrated: tune src/server/seed/generator.ts and rerun tests/unit/demo-story.test.ts (3 anchors) after any metric or generator change.
- 2026-10-09: Ledger/metrics caches are keyed by (workspaceId, dataVersion) and per-ledger WeakMaps; pass a ctx with the current dataVersion after replaceEvents.
- 2026-10-09: Drill-down and weekly reports never re-derive numbers: breakdown services group/sort/page metrics.ts output; report figures come only from buildReportPayload.
- 2026-10-09: Weekly report week (D7) = latest complete ISO week ending on or before min(yesterday, last event date); a partially covered comparison week shows n/a. E2E fixtures start on a Monday and end on a Sunday.
- 2026-10-09: Route handlers do NOT get Next's server-action origin check: add it yourself (see src/app/api/import/route.ts). Cap rows/bytes before parsing; MAX_ROWS x MAX_AMOUNT must stay below MAX_SAFE_INTEGER.
- 2026-10-09: Server error codes are a closed union (src/server/errors.ts); add a code, never match message text in the UI.
- 2026-10-09: Layout audits must include a NON-demo workspace with data (the demo hides actions such as Load demo data).
- 2026-10-09: Never put sr-only on a <table> (wrap it in a div); grid children holding tables need min-w-0; base-ui DialogContent is a grid, give it grid-cols-[minmax(0,1fr)].
- 2026-10-09: Animated numbers keep the final value in an sr-only span; e2e reads that or emulates reduced motion. Wait for hydration before keyboard shortcuts in e2e.
- 2026-10-09: When changing displayed copy or a money format, grep tests/e2e for the old string/regex.
- 2026-10-09: Print CSS must force `html { color-scheme: light; background: #fff }`; next-themes sets color-scheme inline.
- 2026-10-09: Sidebar active state uses the longest matching href (nested /reports/weekly).
- 2026-10-09: E2E runs on port 3140 with one Playwright project per spec (own x-forwarded-for); only one `next dev` per folder can run, so agents must wait for the lock instead of killing processes.
- 2026-10-09: Never rewrite a file via a script that truncates it before the new content is built; untracked files have no git backup.
- 2026-10-09: `npm audit --omit=dev` still lists the drizzle-kit/esbuild chain (dev tooling, 4 moderate); never claim it is clean.

## Deeper docs
- docs/architecture.md
