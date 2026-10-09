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
- Backend dirs: src/server/**, src/app/api/**, src/instrumentation.ts, scripts/**, drizzle/**, src/lib/**, public/sample-pulse.csv   Frontend dirs: src/app/** (not api), src/components/**, src/hooks/**   Tests: tests/unit/** (vitest), tests/e2e/** (playwright)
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

## Deeper docs
- docs/architecture.md
