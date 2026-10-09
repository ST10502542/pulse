import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { sampleCsv } from "@/server/domain/sample-csv";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { event, report, workspace } from "@/server/db/schema";
import { getDashboard } from "@/server/services/dashboard";
import { commitImport, previewImport, ImportError, MAX_BYTES } from "@/server/services/import";
import { replaceEvents } from "@/server/services/data";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const H = "date,customer_id,segment,product,country,event_type,amount";
const csv = (text: string, name = "data.csv") => new File([text], name, { type: "text/csv" });
const sample = () => csv(sampleCsv(new Date("2026-10-09T00:00:00Z")), "sample-pulse.csv");
const rowsOf = (workspaceId: string) => db.select().from(event).where(eq(event.workspaceId, workspaceId)).all();
const versionOf = (workspaceId: string) => db.select().from(workspace).where(eq(workspace.id, workspaceId)).get()!.dataVersion;
const NOW = new Date("2026-10-09T12:00:00Z");

describe("import service", () => {
  it("preview returns the summary and writes nothing", async () => {
    const { ctx } = makeWorkspace();
    const s = await previewImport(ctx, sample());
    expect(s.rows).toBeGreaterThan(50);
    expect(s.sample).toHaveLength(10);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(0);
    expect(versionOf(ctx.workspaceId)).toBe(0);
    expect(s.hasData).toBe(false);
    const full = seedEvents(makeWorkspace(), [ev({ date: "2026-01-05", customerId: "A", type: "renewal" })]);
    expect((await previewImport(full, sample())).hasData).toBe(true);
  });

  it("commit replaces events, bumps the version and deletes weekly reports; other workspaces untouched", async () => {
    const a = makeWorkspace();
    const other = makeWorkspace();
    seedEvents(other, [ev({ date: "2026-01-05", customerId: "X", type: "renewal" })]);
    const ctx = seedEvents(a, [ev({ date: "2026-01-05", customerId: "OLD", type: "renewal" })]);
    db.insert(report).values({ workspaceId: ctx.workspaceId, weekStart: "2026-09-28", weekEnd: "2026-10-04", generatedAt: new Date(), payload: {} as never }).run();
    const s = await commitImport(ctx, sample());
    const rows = rowsOf(ctx.workspaceId);
    expect(rows).toHaveLength(s.rows);
    expect(rows.some((r) => r.customerId === "OLD")).toBe(false);
    expect(rows.some((r) => r.billing === "annual")).toBe(true);
    expect(versionOf(ctx.workspaceId)).toBe(2);
    expect(db.select().from(report).where(eq(report.workspaceId, ctx.workspaceId)).all()).toHaveLength(0);
    expect(rowsOf(other.ctx.workspaceId)).toHaveLength(1);
  });

  it("a failure inside the commit transaction leaves the prior rows identical (AC-S5-4)", () => {
    const a = makeWorkspace();
    const ctx = seedEvents(a, [ev({ date: "2026-01-05", customerId: "KEEP", type: "renewal" })]);
    const before = rowsOf(ctx.workspaceId);
    const v = versionOf(ctx.workspaceId);
    // the second chunk hits the billing CHECK constraint after the delete and the first chunk insert already ran
    const rows = Array.from({ length: 1001 }, (_, i) =>
      ev({ date: "2026-02-01", customerId: `N${i}`, type: "renewal", billing: i === 1000 ? ("weekly" as never) : "monthly" }),
    );
    expect(() => replaceEvents(ctx, rows)).toThrow();
    expect(rowsOf(ctx.workspaceId)).toEqual(before);
    expect(versionOf(ctx.workspaceId)).toBe(v);
  });

  it("an invalid file writes nothing and carries row errors (AC-S5-3)", async () => {
    const { ctx } = makeWorkspace();
    const bad = csv(`${H}\n2026-01-05,C1,SMB,P,US,new,5\n2026-13-01,C2,SMB,P,US,new,5\n`);
    const e = await commitImport(ctx, bad).catch((x) => x);
    expect(e).toBeInstanceOf(ImportError);
    expect(e.code).toBe("VALIDATION");
    expect(e.rowErrors).toEqual([{ row: 3, column: "date", reason: expect.any(String) }]);
    expect(e.totalErrors).toBe(1);
    expect(rowsOf(ctx.workspaceId)).toHaveLength(0);
  });

  it("refuses the demo workspace for preview and commit (AC-S5-8)", async () => {
    const { ctx } = makeWorkspace();
    const demo = { ...ctx, isDemo: true };
    await expect(previewImport(demo, sample())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(commitImport(demo, sample())).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rowsOf(ctx.workspaceId)).toHaveLength(0);
  });

  it("rejects empty, oversize and non-csv files (AC-S5-5)", async () => {
    const { ctx } = makeWorkspace();
    await expect(previewImport(ctx, csv(""))).rejects.toThrow("CSV files must be between 1 byte and 10 MB.");
    await expect(previewImport(ctx, csv("x".repeat(MAX_BYTES + 1)))).rejects.toThrow("CSV files must be between 1 byte and 10 MB.");
    await expect(previewImport(ctx, csv(`${H}\n`, "data.txt"))).rejects.toThrow("Upload a .csv file.");
    await expect(previewImport(ctx, csv(`${H}\n`, "DATA.CSV"))).rejects.toThrow("The file has no data rows.");
  });

  it("rate-limits per workspace at 10 per 15 minutes", async () => {
    const { ctx } = makeWorkspace();
    for (let i = 0; i < 10; i++) await previewImport(ctx, sample());
    await expect(previewImport(ctx, sample())).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(previewImport(makeWorkspace().ctx, sample())).resolves.toBeDefined();
  });

  it("the tiny fixture imports but the dashboard forecast says there is not enough data", async () => {
    const a = makeWorkspace();
    const tiny = csv(readFileSync("tests/fixtures/tiny-pulse.csv", "utf8"), "tiny-pulse.csv");
    await commitImport(a.ctx, tiny);
    const d = getDashboard({ ...a.ctx, dataVersion: versionOf(a.ctx.workspaceId) }, "1m", NOW);
    expect(d.forecast).toEqual({ ok: false, reason: "Forecast needs at least 6 months of data." });
  });

  it("the sample is enough to forecast", async () => {
    const a = makeWorkspace();
    await commitImport(a.ctx, sample());
    const d = getDashboard({ ...a.ctx, dataVersion: versionOf(a.ctx.workspaceId) }, "1m", NOW);
    expect(d.forecast.ok).toBe(true);
  });
});
