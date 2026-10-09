import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { TENANT_TABLES, event, report } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ev, makeWorkspace } from "../helpers";

const row = (workspaceId: string, customerId: string) => ({ ...ev({ date: "2026-01-01", customerId, type: "renewal" }), workspaceId });
const rowsOf = (workspaceId: string) => db.select().from(event).where(eq(event.workspaceId, workspaceId)).all();

describe("tenant()", () => {
  it("every tenant table has a workspaceId column", () => {
    for (const table of TENANT_TABLES) expect(table.workspaceId).toBeDefined();
  });

  it("insertMany forces the caller's workspaceId even when a row forges another", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    tenant(a.ctx).insertMany(event, [row(b.ctx.workspaceId, "C1")]);
    expect(rowsOf(a.ctx.workspaceId)).toHaveLength(1);
    expect(rowsOf(b.ctx.workspaceId)).toHaveLength(0);
  });

  it("select / updateWhere / deleteWhere never touch another workspace's rows", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    tenant(a.ctx).insertMany(event, [row("x", "A1")]);
    tenant(b.ctx).insertMany(event, [row("x", "B1")]);
    const t = tenant(a.ctx);
    expect(t.select({ id: event.id }, event).all()).toHaveLength(1);
    t.updateWhere(event, { amountCents: 5, workspaceId: b.ctx.workspaceId }, eq(event.type, "renewal"));
    expect(rowsOf(b.ctx.workspaceId)[0].amountCents).toBe(10_000);
    expect(rowsOf(a.ctx.workspaceId)[0]).toMatchObject({ amountCents: 5, workspaceId: a.ctx.workspaceId });
    t.deleteWhere(event);
    expect(rowsOf(b.ctx.workspaceId)).toHaveLength(1);
    expect(rowsOf(a.ctx.workspaceId)).toHaveLength(0);
  });

  it("transaction rolls back on throw", () => {
    const a = makeWorkspace();
    expect(() =>
      tenant(a.ctx).transaction((t) => {
        t.insertMany(event, [row("x", "T1")]);
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(rowsOf(a.ctx.workspaceId)).toHaveLength(0);
  });

  it("upsert: DO NOTHING keeps the original, DO UPDATE replaces and never changes workspaceId", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const t = tenant(a.ctx);
    const base = { weekStart: "2026-09-28", weekEnd: "2026-10-04", generatedAt: new Date(1), payload: { n: 1 } as never };
    t.upsert(report, base, [report.workspaceId, report.weekStart], null);
    t.upsert(report, { ...base, payload: { n: 2 } as never }, [report.workspaceId, report.weekStart], null);
    const get = () => db.select().from(report).where(eq(report.workspaceId, a.ctx.workspaceId)).all();
    expect(get()).toHaveLength(1);
    expect(get()[0].payload).toEqual({ n: 1 });
    t.upsert(report, { ...base, payload: { n: 3 } as never }, [report.workspaceId, report.weekStart], { payload: { n: 3 } as never, workspaceId: b.ctx.workspaceId });
    expect(get()).toHaveLength(1);
    expect(get()[0].payload).toEqual({ n: 3 });
    expect(db.select().from(report).where(eq(report.workspaceId, b.ctx.workspaceId)).all()).toHaveLength(0);
    // get() by id is scoped: the other workspace cannot read it
    expect(() => tenant(b.ctx).get(report, get()[0].id)).toThrowError(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(tenant(a.ctx).get(report, get()[0].id).id).toBe(get()[0].id);
  });
});
