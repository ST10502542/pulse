import { desc } from "drizzle-orm";
import { bumpDataVersion, findWorkspaceBySlug } from "@/server/db/identity";
import { event, report } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { latestCompleteMonth, todayIn } from "@/server/domain/dates";
import { buildLedger, type Ev, type Ledger } from "@/server/domain/metrics";
import { forbidden } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { DEMO_SLUG } from "@/server/seed/constants";
import { generateDemoEvents } from "@/server/seed/generator";
import type { Ctx } from "@/server/context";

// shortcut: per-process cache; fine for single-instance local run.
const MAX_CACHED = 16;
const cache = new Map<string, { version: number; ledger: Ledger }>();

/** The workspace's whole ledger, cached per workspace and data version (a replacement bumps the version). */
export function loadLedger(ws: { workspaceId: string; dataVersion: number }): Ledger {
  const hit = cache.get(ws.workspaceId);
  if (hit && hit.version === ws.dataVersion) return hit.ledger;
  const rows = tenant(ws)
    .select(
      { date: event.date, customerId: event.customerId, segment: event.segment, product: event.product, country: event.country, type: event.type, amountCents: event.amountCents, billing: event.billing },
      event,
    )
    .all();
  const ledger = buildLedger(rows);
  cache.delete(ws.workspaceId);
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!); // oldest first
  cache.set(ws.workspaceId, { version: ws.dataVersion, ledger });
  return ledger;
}

export const hasData = (ctx: { workspaceId: string }) =>
  tenant(ctx).select({ id: event.id }, event).limit(1).get() !== undefined;

/** Synchronous all-or-nothing replace: existing events and (now stale) weekly reports go, the data version bumps. */
export function replaceEvents(ctx: { workspaceId: string }, rows: Ev[]) {
  tenant(ctx).transaction((t) => {
    t.deleteWhere(event);
    t.deleteWhere(report);
    for (let i = 0; i < rows.length; i += 1000) t.insertMany(event, rows.slice(i, i + 1000));
    bumpDataVersion(t, ctx.workspaceId);
  });
}

export function loadDemoData(ctx: Ctx, now: Date) {
  if (ctx.isDemo) throw forbidden();
  rateLimit(`demo-load:${ctx.workspaceId}`, 5, 15 * 60_000);
  const rows = generateDemoEvents(latestCompleteMonth(todayIn(ctx.timezone, now)));
  replaceEvents(ctx, rows);
  return { rows: rows.length };
}

/** Keeps the shared demo's planted story in the latest complete month (open question 6). No-op when already fresh. */
export function refreshDemoIfStale(now: Date) {
  const ws = findWorkspaceBySlug(DEMO_SLUG);
  if (!ws) return;
  const newest = tenant({ workspaceId: ws.id }).select({ date: event.date }, event).orderBy(desc(event.date)).limit(1).get();
  const want = latestCompleteMonth(todayIn(ws.timezone, now));
  if (newest?.date.slice(0, 7) !== want) replaceEvents({ workspaceId: ws.id }, generateDemoEvents(want));
}

