// Pre-tenant identity lookups (before a ctx exists). Lives in db/** so raw db access stays contained.
import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import { member, session, user, workspace } from "./schema";
import { unscopedDb, type Tenant } from "./tenant";

export const findUserByEmail = (email: string) =>
  db.select().from(user).where(eq(user.email, email.toLowerCase())).get();

export const deleteUser = (userId: string) => db.delete(user).where(eq(user.id, userId)).run();

/** Pass the caller's tenant to run inside its transaction. */
export const deleteSessions = (userId: string, t?: Tenant) =>
  (t ? unscopedDb(t) : db).delete(session).where(eq(session.userId, userId)).run();

export const findMembership = (userId: string) =>
  db
    .select({
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      timezone: workspace.timezone,
      dataVersion: workspace.dataVersion,
    })
    .from(member)
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .where(eq(member.userId, userId))
    .get();

/** Signup: the workspace does not exist yet, so no tenant() is possible. One transaction: workspace + member. */
export const createWorkspaceWithOwner = (w: { id: string; name: string; slug: string; timezone: string }, userId: string) =>
  db.transaction((tx) => {
    tx.insert(workspace).values(w).run();
    tx.insert(member).values({ workspaceId: w.id, userId }).run();
  });

/** Runs on the caller's transaction so the bump commits (or rolls back) with the data change. */
export const bumpDataVersion = (t: Tenant, workspaceId: string) =>
  unscopedDb(t)
    .update(workspace)
    .set({ dataVersion: sql`${workspace.dataVersion} + 1` })
    .where(eq(workspace.id, workspaceId))
    .run();

export const setWorkspaceTimezone = (workspaceId: string, tz: string) =>
  db.update(workspace).set({ timezone: tz }).where(eq(workspace.id, workspaceId)).run();

export const findWorkspaceBySlug = (slug: string) =>
  db
    .select({ id: workspace.id, timezone: workspace.timezone, dataVersion: workspace.dataVersion })
    .from(workspace)
    .where(eq(workspace.slug, slug))
    .get();

export const listWorkspacesForReports = () =>
  db
    .select({ workspaceId: workspace.id, timezone: workspace.timezone, dataVersion: workspace.dataVersion })
    .from(workspace)
    .all();
