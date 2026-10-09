import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { findMembership } from "@/server/db/identity";
import { UnauthenticatedError } from "@/server/errors";
import { DEMO_SLUG } from "@/server/seed/constants";

export type Ctx = {
  userId: string;
  userName: string;
  workspaceId: string;
  workspaceName: string;
  timezone: string;
  dataVersion: number;
  isDemo: boolean;
};

/** Session + member row, checked on every request. */
export const requireCtx = cache(async (): Promise<Ctx> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new UnauthenticatedError();
  const m = findMembership(session.user.id);
  if (!m) throw new UnauthenticatedError();
  return {
    userId: session.user.id,
    userName: session.user.name,
    workspaceId: m.workspaceId,
    workspaceName: m.workspaceName,
    timezone: m.timezone,
    dataVersion: m.dataVersion,
    isDemo: m.workspaceSlug === DEMO_SLUG,
  };
});

export async function requirePageCtx(): Promise<Ctx> {
  try {
    return await requireCtx();
  } catch (e) {
    if (e instanceof UnauthenticatedError) redirect("/login");
    throw e;
  }
}
