import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() })); // no cookie -> no session

import { db } from "@/server/db";
import { event } from "@/server/db/schema";
import { loadDemoData } from "@/server/actions/data";
import { makeWorkspace } from "../helpers";

describe("protected server actions (AC-S1-6)", () => {
  it("loadDemoData without a session is UNAUTHENTICATED and changes nothing", async () => {
    const a = makeWorkspace();
    const res = await loadDemoData({});
    expect(res).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(db.select().from(event).where(eq(event.workspaceId, a.ctx.workspaceId)).all()).toHaveLength(0);
  });
});
