// CSV import parsing. Pure: no DB, no clock. All-or-nothing: any invalid row rejects the whole file (AC-S5-3).
import Papa from "papaparse";
import { isAlpha2 } from "@/lib/countries";
import { BILLINGS, EVENT_TYPES, SEGMENTS, buildLedger, dollarsToCents, type Billing, type Ev, type EventType, type Segment } from "./metrics";

export const MAX_ROWS = 150_000; // the dashboard perf budget (D1 carry-over); the spec's 200k is superseded
export const MAX_AMOUNT_CENTS = 1_000_000_000; // $10,000,000.00 per row; 150k rows x cap = 1.5e14 < 2^53
export const MAX_ERRORS = 50;
const MAX_RECORDS = MAX_ROWS * 2; // physical records incl. header and blank lines

export const REQUIRED_COLUMNS = ["date", "customer_id", "segment", "product", "country", "event_type", "amount"] as const;
type Column = (typeof REQUIRED_COLUMNS)[number] | "billing";

export type RowError = { row: number; column: string; reason: string };
export type ImportSummary = {
  rows: number;
  customers: number;
  dateFrom: string;
  dateTo: string;
  sample: Record<Column, string>[]; // first 10; `billing` is always filled (monthly when absent)
  warnings: { churnWithoutCustomer: number };
};
/** What POST /api/import?mode=preview returns: the summary plus whether the workspace already holds data. */
export type PreviewSummary = ImportSummary & { hasData: boolean };
export type CsvResult =
  | { ok: true; rows: Ev[]; summary: ImportSummary }
  | { ok: false; message: string; rowErrors: RowError[]; totalErrors: number };

const fail = (message: string, rowErrors: RowError[] = [], totalErrors = rowErrors.length): CsvResult => ({ ok: false, message, rowErrors, totalErrors });
const canon = <T extends string>(allowed: readonly T[], v: string) => allowed.find((a) => a.toLowerCase() === v.toLowerCase());

function realDate(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function parseEventsCsv(text: string): CsvResult {
  // preview bounds memory: 10 MB of bare newlines is ~10M records (1.2 GB heap) otherwise. Blank lines count toward the cap.
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { delimiter: ",", skipEmptyLines: false, preview: MAX_RECORDS + 1 });
  if (parsed.data.length > MAX_RECORDS) return fail(`Files are limited to ${MAX_ROWS.toLocaleString("en-US")} rows.`);
  const quoteError = parsed.errors.find((e) => e.type === "Quotes");
  if (quoteError) return fail("The file has a quoted value that is never closed.", [{ row: (quoteError.row ?? 0) + 1, column: "-", reason: "Unclosed quote" }]);
  // Row number = record number in the file (header = 1). Blank records are skipped but still counted.
  const records = parsed.data.map((cells, i) => ({ row: i + 1, cells })).filter((r) => r.cells.some((c) => c.trim() !== ""));
  const header = records.shift();
  if (!header) return fail("The file has no data rows.");

  const names = header.cells.map((c) => c.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length) return fail("The file is missing required columns.", missing.map((c) => ({ row: 1, column: c, reason: "Missing column" })));
  if (records.length === 0) return fail("The file has no data rows.");
  if (records.length > MAX_ROWS) return fail(`Files are limited to ${MAX_ROWS.toLocaleString("en-US")} rows.`);
  // Looked up once: per-cell indexOf over a multi-million-column header pins the CPU for hours.
  const idx = Object.fromEntries([...REQUIRED_COLUMNS, "billing"].map((c) => [c, names.indexOf(c)])) as Record<Column, number>;
  const at = (c: Column) => idx[c]; // -1 for the optional billing column when absent

  const rows: Ev[] = [];
  const sample: ImportSummary["sample"] = [];
  const errors: RowError[] = [];
  let totalErrors = 0;
  let total = 0;
  for (const { row, cells } of records) {
    const rowErrors: RowError[] = [];
    const bad = (column: string, reason: string) => rowErrors.push({ row, column, reason });
    const get = (c: Column) => (at(c) < 0 ? "" : (cells[at(c)] ?? "").trim());

    const date = get("date");
    if (!realDate(date)) bad("date", "Use a real date as YYYY-MM-DD between 2000 and 2100");
    const customerId = get("customer_id");
    if (!customerId) bad("customer_id", "Required");
    else if (customerId.length > 64) bad("customer_id", "At most 64 characters");
    const segment = canon(SEGMENTS, get("segment"));
    if (!segment) bad("segment", `Must be one of ${SEGMENTS.join(", ")}`);
    const product = get("product");
    if (!product) bad("product", "Required");
    else if (product.length > 80) bad("product", "At most 80 characters");
    const country = get("country").toUpperCase();
    if (!isAlpha2(country)) bad("country", "Must be an ISO 3166-1 alpha-2 code such as US");
    const type = canon(EVENT_TYPES, get("event_type"));
    if (!type) bad("event_type", `Must be one of ${EVENT_TYPES.join(", ")}`);
    const billing = get("billing") === "" ? "monthly" : canon(BILLINGS, get("billing"));
    if (!billing) bad("billing", `Must be monthly or annual (or empty for monthly)`);

    const amount = get("amount");
    let cents = 0;
    if (amount === "") {
      if (type === "new" || type === "renewal") bad("amount", "Required for new and renewal events");
    } else if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount)) bad("amount", "Must be a plain non-negative number with up to 2 decimals");
    else {
      cents = dollarsToCents(amount);
      if (cents > MAX_AMOUNT_CENTS) bad("amount", "At most 10,000,000.00 per row");
      else if (cents !== 0 && (type === "trial" || type === "churn")) bad("amount", "Must be empty or 0 for trial and churn events");
    }

    if (rowErrors.length) {
      totalErrors += rowErrors.length;
      errors.push(...rowErrors.slice(0, MAX_ERRORS - errors.length));
      continue;
    }
    total += cents;
    rows.push({ date, customerId, segment: segment as Segment, product, country, type: type as EventType, amountCents: cents, billing: billing as Billing });
    if (sample.length < 10) sample.push({ date, customer_id: customerId, segment: segment!, product, country, event_type: type!, amount, billing: billing! });
  }
  if (totalErrors) return fail("Fix the errors below and upload the file again. Nothing was imported.", errors, totalErrors);
  if (!Number.isSafeInteger(total)) return fail("The amounts in this file add up to too much.");

  const dates = rows.map((r) => r.date).sort();
  const churnWithoutCustomer = buildLedger(rows).events.filter((e) => e.type === "churn" && e.role === "ignored").length;
  return {
    ok: true,
    rows,
    summary: {
      rows: rows.length,
      customers: new Set(rows.map((r) => r.customerId)).size,
      dateFrom: dates[0],
      dateTo: dates[dates.length - 1],
      sample,
      warnings: { churnWithoutCustomer },
    },
  };
}
