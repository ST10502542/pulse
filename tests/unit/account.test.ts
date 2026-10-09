import { count, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { account, member, user, workspace } from "@/server/db/schema";
import { signupWithWorkspace } from "@/server/services/account";

const counts = () => ({
  users: db.select({ n: count() }).from(user).get()!.n,
  workspaces: db.select({ n: count() }).from(workspace).get()!.n,
  members: db.select({ n: count() }).from(member).get()!.n,
});

const valid = { name: "Ada", email: "ada@example.com", password: "password123", timezone: "America/New_York" };

describe("signupWithWorkspace", () => {
  it("creates exactly one user, workspace and member with the input timezone (AC-S1-1)", async () => {
    const before = counts();
    const { userId, workspaceId } = await signupWithWorkspace(valid);
    const after = counts();
    expect([after.users - before.users, after.workspaces - before.workspaces, after.members - before.members]).toEqual([1, 1, 1]);
    expect(db.select().from(member).where(eq(member.userId, userId)).get()?.workspaceId).toBe(workspaceId);
    const ws = db.select().from(workspace).where(eq(workspace.id, workspaceId)).get();
    expect(ws).toMatchObject({ name: "Ada's workspace", timezone: "America/New_York", dataVersion: 0 });
    expect(ws?.slug).toMatch(/^ada-[a-z0-9]{6}$/);
    const acc = db.select().from(account).where(eq(account.userId, userId)).get();
    expect(acc?.password).toBeTruthy();
    expect(acc?.password).not.toBe(valid.password); // hashed, never raw
  });

  it("stores an invalid timezone as UTC", async () => {
    const { workspaceId } = await signupWithWorkspace({ ...valid, email: "tz@example.com", timezone: "Mars/Olympus" });
    expect(db.select().from(workspace).where(eq(workspace.id, workspaceId)).get()?.timezone).toBe("UTC");
  });

  it("rejects a duplicate email with the generic message and creates nothing (AC-S1-2)", async () => {
    await signupWithWorkspace({ ...valid, email: "dup@example.com" });
    const before = counts();
    await expect(signupWithWorkspace({ ...valid, email: "dup@example.com" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Could not create an account with these details.",
    });
    expect(counts()).toEqual(before);
  });

  it.each([
    ["password", { password: "short" }, "Password must be at least 8 characters"],
    ["email", { email: "not-an-email" }, undefined],
    ["name", { name: "   " }, "Name is required"],
  ])("rejects invalid %s with a field error and creates nothing (AC-S1-3)", async (field, patch, msg) => {
    const before = counts();
    const err = await signupWithWorkspace({ ...valid, email: "v@example.com", ...patch }).catch((e) => e);
    expect(err.code).toBe("VALIDATION");
    expect(err.fieldErrors[field]?.length).toBeGreaterThan(0);
    if (msg) expect(err.fieldErrors[field]).toContain(msg);
    expect(counts()).toEqual(before);
  });

  it("reserves the demo email domain", async () => {
    const before = counts();
    const err = await signupWithWorkspace({ ...valid, email: "me@pulse.test" }).catch((e) => e);
    expect(err.code).toBe("VALIDATION");
    expect(err.fieldErrors.email).toContain("This email domain is reserved for the demo");
    expect(counts()).toEqual(before);
  });

  it("double submit creates exactly one user, workspace and member", async () => {
    const before = counts();
    const input = { ...valid, email: "race@example.com" };
    const results = await Promise.allSettled([signupWithWorkspace(input), signupWithWorkspace(input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const after = counts();
    expect([after.users - before.users, after.workspaces - before.workspaces, after.members - before.members]).toEqual([1, 1, 1]);
  });

  it("cleans up the user when workspace creation fails", async () => {
    db.run(sql`CREATE TRIGGER fail_ws BEFORE INSERT ON workspace WHEN NEW.name = 'Boom''s workspace' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    try {
      const before = counts();
      await expect(signupWithWorkspace({ ...valid, email: "boom@example.com", name: "Boom" })).rejects.toThrow();
      expect(counts()).toEqual(before);
      expect(db.select().from(user).where(eq(user.email, "boom@example.com")).get()).toBeUndefined();
    } finally {
      db.run(sql`DROP TRIGGER IF EXISTS fail_ws`);
    }
  });
});
