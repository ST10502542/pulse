// Child process for tests/unit/slice6-acceptance.test.ts: its own SQLite connection against a shared file DB, so the race is real.
import { runMigrations, db } from "@/server/db";
import { generateWeeklyReport } from "@/server/services/reports";
import { ev, makeWorkspace, seedEvents } from "../helpers";

const [mode, wsId] = process.argv.slice(2);
const NOW = new Date("2026-10-09T12:00:00Z");

if (mode === "setup") {
  runMigrations(db);
  const ctx = seedEvents(makeWorkspace(), [ev({ date: "2026-09-28", customerId: "R1", type: "new", amountCents: 12_300 }), ev({ date: "2026-10-04", customerId: "R1", type: "trial" })]);
  console.log(JSON.stringify({ workspaceId: ctx.workspaceId, dataVersion: ctx.dataVersion }));
} else {
  const ws = { workspaceId: wsId, timezone: "UTC", dataVersion: Number(process.argv[4]) };
  const ids = new Set<string | null>();
  for (let i = 0; i < 6; i++) ids.add(generateWeeklyReport(ws, NOW, i % 2 ? "replace" : "keep"));
  console.log(JSON.stringify([...ids]));
}
