// Seeds the "Northwind Cloud" demo workspace. Allowed raw-db user: only used to reset the demo.
// The user goes through Better Auth; the events go through the scoped replaceEvents.
import { and, eq, like, ne } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { createWorkspaceWithOwner, findUserByEmail } from "@/server/db/identity";
import { member, user, workspace } from "@/server/db/schema";
import { latestCompleteMonth, todayIn } from "@/server/domain/dates";
import { replaceEvents } from "@/server/services/data";
import { DEMO_DOMAIN, DEMO_EMAIL, DEMO_NAME, DEMO_PASSWORD, DEMO_TZ } from "./data";
import { DEMO_SLUG } from "./constants";
import { generateDemoEvents } from "./generator";

/** Deletes the demo workspace (by slug) and demo users (by email domain), then recreates everything. Other workspaces are untouched. */
export async function seedDemo(now = new Date()) {
  // 1. Reset. Fail closed if any @pulse.test account belongs to another workspace: never delete a non-demo user.
  const old = db.select({ id: workspace.id }).from(workspace).where(eq(workspace.slug, DEMO_SLUG)).get();
  const foreign = db
    .select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(like(user.email, `%@${DEMO_DOMAIN}`), old ? ne(member.workspaceId, old.id) : undefined))
    .all();
  if (foreign.length) throw new Error(`Refusing to reset the demo: ${foreign.map((f) => f.email).join(", ")} belong to another workspace`);
  // One transaction: if the user delete fails (FK), the demo workspace is not left deleted.
  db.transaction((tx) => {
    if (old) tx.delete(workspace).where(eq(workspace.id, old.id)).run(); // cascades to every tenant table
    tx.delete(user).where(like(user.email, `%@${DEMO_DOMAIN}`)).run();
  });

  // 2. User (Better Auth hashes the password); confirm the row is real before creating dependents.
  const res = await auth.api.signUpEmail({ body: { name: "Demo User", email: DEMO_EMAIL, password: DEMO_PASSWORD } });
  if (findUserByEmail(DEMO_EMAIL)?.id !== res.user.id) throw new Error(`Could not create demo user ${DEMO_EMAIL}`);

  // 3. Workspace + 24 months of events
  const workspaceId = crypto.randomUUID();
  createWorkspaceWithOwner({ id: workspaceId, name: DEMO_NAME, slug: DEMO_SLUG, timezone: DEMO_TZ }, res.user.id);
  replaceEvents({ workspaceId }, generateDemoEvents(latestCompleteMonth(todayIn(DEMO_TZ, now))));
}
