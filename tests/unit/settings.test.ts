import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { workspace } from "@/server/db/schema";
import { isIanaTimeZone, latestCompleteMonth, todayIn } from "@/server/domain/dates";
import { updateTimezone } from "@/server/services/settings";
import { makeWorkspace } from "../helpers";

const tzOf = (id: string) => db.select().from(workspace).where(eq(workspace.id, id)).get()!.timezone;
const INSTANT = new Date("2026-10-31T12:00:00Z");

describe("updateTimezone", () => {
  it("stores a valid IANA zone, and the new zone moves the latest complete month boundary", () => {
    const { ctx } = makeWorkspace({ tz: "UTC" });
    expect(latestCompleteMonth(todayIn(ctx.timezone, INSTANT))).toBe("2026-09");
    expect(updateTimezone(ctx, "Pacific/Kiritimati")).toEqual({ timezone: "Pacific/Kiritimati" }); // already Nov 1 there
    const tz = tzOf(ctx.workspaceId);
    expect(latestCompleteMonth(todayIn(tz, INSTANT))).toBe("2026-10");
  });

  it("accepts UTC and rejects invalid, aliased and junk zones without changing the row", () => {
    const { ctx } = makeWorkspace({ tz: "Europe/Berlin" });
    for (const bad of ["Mars/Base", "est", "+01:00", "", "Europe/berlin ", "x".repeat(100)]) {
      expect(() => updateTimezone(ctx, bad), bad).toThrowError(expect.objectContaining({ code: "VALIDATION", fieldErrors: { timezone: expect.any(Array) } }));
    }
    expect(tzOf(ctx.workspaceId)).toBe("Europe/Berlin");
    expect(isIanaTimeZone("UTC")).toBe(true);
    expect(updateTimezone(ctx, "UTC")).toEqual({ timezone: "UTC" });
  });

  it("is forbidden in the demo workspace", () => {
    const { ctx } = makeWorkspace({ tz: "UTC" });
    expect(() => updateTimezone({ ...ctx, isDemo: true }, "Asia/Tokyo")).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(tzOf(ctx.workspaceId)).toBe("UTC");
  });
});
