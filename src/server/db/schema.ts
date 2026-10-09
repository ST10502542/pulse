import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { BILLINGS, EVENT_TYPES, SEGMENTS } from "@/server/domain/metrics";
import type { ReportPayload } from "@/server/domain/report-payload";
import { user } from "./auth-schema";

export * from "./auth-schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const wsId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });
const ms = (name: string) => integer(name, { mode: "timestamp_ms" });

export const workspace = sqliteTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("UTC"),
  dataVersion: integer("data_version").notNull().default(0), // bumped on every data replacement (ledger cache key)
  createdAt: createdAt(),
});

export const member = sqliteTable(
  "member",
  {
    id: id(),
    workspaceId: wsId(),
    // unique: one workspace per account (story Q1)
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("member_workspace_idx").on(t.workspaceId)],
);

/** One CSV row = one business event. `date` is a workspace-local calendar date. */
export const event = sqliteTable(
  "event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workspaceId: wsId(),
    date: text("date").notNull(),
    customerId: text("customer_id").notNull(),
    segment: text("segment", { enum: SEGMENTS }).notNull(),
    product: text("product").notNull(),
    country: text("country").notNull(),
    type: text("type", { enum: EVENT_TYPES }).notNull(),
    amountCents: integer("amount_cents").notNull(), // the amount actually billed
    billing: text("billing", { enum: BILLINGS }).notNull().default("monthly"),
  },
  (t) => [index("event_ws_date_idx").on(t.workspaceId, t.date), check("event_billing_check", sql`${t.billing} in ('monthly','annual')`)],
);

export const report = sqliteTable(
  "report",
  {
    id: id(),
    workspaceId: wsId(),
    weekStart: text("week_start").notNull(),
    weekEnd: text("week_end").notNull(),
    generatedAt: ms("generated_at").notNull(),
    payload: text("payload", { mode: "json" }).$type<ReportPayload>().notNull(),
  },
  (t) => [uniqueIndex("report_ws_week").on(t.workspaceId, t.weekStart)],
);

/** Every table carrying workspaceId. Later slices append theirs. */
export const TENANT_TABLES = [member, event, report] as const;
