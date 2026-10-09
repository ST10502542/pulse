import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { member, user, workspace } from "@/server/db/schema";
import type { Ctx } from "@/server/context";
import type { Ev } from "@/server/domain/metrics";
import { replaceEvents } from "@/server/services/data";

let n = 0;

/** Inserts user + workspace + member directly (no Better Auth) and returns a ctx. */
export function makeWorkspace({ tz = "UTC", slug }: { tz?: string; slug?: string } = {}) {
  const i = ++n;
  const userId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();
  db.insert(user).values({ id: userId, name: `User ${i}`, email: `u${i}-${userId}@test.dev` }).run();
  db.insert(workspace).values({ id: workspaceId, name: `Workspace ${i}`, slug: slug ?? `ws-${i}-${workspaceId}`, timezone: tz }).run();
  db.insert(member).values({ workspaceId, userId }).run();
  const ctx: Ctx = { userId, userName: `User ${i}`, workspaceId, workspaceName: `Workspace ${i}`, timezone: tz, dataVersion: 0, isDemo: false };
  return { ctx };
}

/** Event builder: only what a test cares about. */
export const ev = (p: Partial<Ev> & Pick<Ev, "date" | "customerId" | "type">): Ev => ({
  segment: "SMB",
  product: "Starter",
  country: "US",
  amountCents: p.type === "trial" || p.type === "churn" ? 0 : 10_000,
  ...p,
});

/** Replaces the workspace's events and returns a ctx carrying the bumped dataVersion. */
export function seedEvents(ws: { ctx: Ctx }, rows: Ev[]): Ctx {
  replaceEvents(ws.ctx, rows);
  const row = db.select({ v: workspace.dataVersion }).from(workspace).where(eq(workspace.id, ws.ctx.workspaceId)).get()!;
  return { ...ws.ctx, dataVersion: row.v };
}
