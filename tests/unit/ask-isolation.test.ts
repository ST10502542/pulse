import { describe, expect, it } from "vitest";
import { ev, makeWorkspace, seedEvents } from "../helpers";
import { ask } from "@/server/services/ask";

const NOW = new Date("2026-09-09T12:00:00Z");

describe("Ask Pulse is tenant-scoped (AC-S1-9)", () => {
  it("workspace A's answers ignore workspace B's rows", async () => {
    const a = seedEvents(makeWorkspace(), [
      ev({ date: "2026-07-10", customerId: "A1", type: "renewal", amountCents: 10_000 }),
      ev({ date: "2026-08-10", customerId: "A1", type: "renewal", amountCents: 10_000 }),
    ]);
    const b = seedEvents(makeWorkspace(), [
      ev({ date: "2026-07-10", customerId: "B1", type: "renewal", amountCents: 99_999_900 }),
      ev({ date: "2026-08-10", customerId: "B1", type: "renewal", amountCents: 99_999_900 }),
    ]);
    const empty = makeWorkspace().ctx;
    const ra = await ask(a, "what is revenue this month", NOW);
    const rb = await ask(b, "what is revenue this month", NOW);
    expect(ra.message).toContain("$100");
    expect(ra.message).not.toContain("1.00M");
    expect(rb.message).toContain("$1.00M");
    expect((await ask(empty, "what is revenue this month", NOW)).kind).toBe("empty_workspace");
  });
});
