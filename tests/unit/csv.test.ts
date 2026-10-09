import { sampleCsv } from "@/server/domain/sample-csv";
import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_CENTS, MAX_ROWS, parseEventsCsv } from "@/server/domain/csv";

const H = "date,customer_id,segment,product,country,event_type,amount";
const ok = (...lines: string[]) => parseEventsCsv([H, ...lines].join("\n"));
const errs = (r: ReturnType<typeof parseEventsCsv>) => {
  if (r.ok) throw new Error("expected rejection");
  return r;
};
const GOOD = "2026-01-05,C1,SMB,Starter,us,new,49.50";

describe("parseEventsCsv", () => {
  it("accepts a valid row, canonicalizing case and cents", () => {
    const r = ok("2026-01-05,C1,smb,Starter,us,NEW,49.5");
    expect(r.ok && r.rows[0]).toEqual({ date: "2026-01-05", customerId: "C1", segment: "SMB", product: "Starter", country: "US", type: "new", amountCents: 4950, billing: "monthly" });
  });

  it.each([
    ["bad date", "2026-02-30,C1,SMB,P,US,new,1", "date"],
    ["wrong format", "01/05/2026,C1,SMB,P,US,new,1", "date"],
    ["year out of range", "1999-01-05,C1,SMB,P,US,new,1", "date"],
    ["empty customer", "2026-01-05,,SMB,P,US,new,1", "customer_id"],
    ["long customer", `2026-01-05,${"x".repeat(65)},SMB,P,US,new,1`, "customer_id"],
    ["unknown segment", "2026-01-05,C1,Giant,P,US,new,1", "segment"],
    ["empty product", "2026-01-05,C1,SMB,,US,new,1", "product"],
    ["not alpha-2", "2026-01-05,C1,SMB,P,USA,new,1", "country"],
    ["unassigned alpha-2", "2026-01-05,C1,SMB,P,ZZ,new,1", "country"],
    ["unknown type", "2026-01-05,C1,SMB,P,US,refund,1", "event_type"],
    ["negative amount", "2026-01-05,C1,SMB,P,US,new,-5", "amount"],
    ["non-numeric amount", "2026-01-05,C1,SMB,P,US,new,abc", "amount"],
    ["formula amount", "2026-01-05,C1,SMB,P,US,new,=1+1", "amount"],
    ["three decimals", "2026-01-05,C1,SMB,P,US,new,1.234", "amount"],
    ["missing amount on new", "2026-01-05,C1,SMB,P,US,new,", "amount"],
    ["amount on churn", "2026-01-05,C1,SMB,P,US,churn,5", "amount"],
    ["amount on trial", "2026-01-05,C1,SMB,P,US,trial,0.01", "amount"],
  ])("rejects %s with row, column and reason", (_n, line, column) => {
    const r = errs(ok(GOOD, line));
    expect(r.rowErrors).toEqual([{ row: 3, column, reason: expect.any(String) }]);
    expect(r.totalErrors).toBe(1);
  });

  it("allows empty or zero amounts on trial and churn", () => {
    const r = ok("2026-01-05,C1,SMB,P,US,trial,", "2026-01-06,C1,SMB,P,US,churn,0.00");
    expect(r.ok).toBe(true);
  });

  it("caps per-row amount and keeps the sum a safe integer", () => {
    expect(MAX_AMOUNT_CENTS * MAX_ROWS).toBeLessThan(Number.MAX_SAFE_INTEGER);
    expect(ok("2026-01-05,C1,SMB,P,US,new,10000000.00").ok).toBe(true);
    const r = errs(ok("2026-01-05,C1,SMB,P,US,new,10000000.01"));
    expect(r.rowErrors[0]).toMatchObject({ row: 2, column: "amount" });
    expect(errs(ok("2026-01-05,C1,SMB,P,US,new,999999999999.00")).rowErrors[0].column).toBe("amount");
  });

  it("validates the optional billing column per row (D1)", () => {
    const hb = `${H},billing`;
    const r = parseEventsCsv([hb, "2026-01-05,C1,SMB,P,US,new,120,Annual", "2026-01-06,C2,SMB,P,US,new,10,", "2026-01-07,C3,SMB,P,US,new,10,yearly"].join("\n"));
    expect(errs(r).rowErrors).toEqual([{ row: 4, column: "billing", reason: expect.stringContaining("monthly or annual") }]);
    const good = parseEventsCsv([hb, "2026-01-05,C1,SMB,P,US,new,120,Annual", "2026-01-06,C2,SMB,P,US,new,10,"].join("\n"));
    expect(good.ok && good.rows.map((x) => x.billing)).toEqual(["annual", "monthly"]);
  });

  it("collects every error, returns the first 50 and the total (AC-S5-3)", () => {
    const r = errs(ok(...Array.from({ length: 80 }, () => "2026-01-05,,SMB,P,US,new,1")));
    expect(r.rowErrors).toHaveLength(50);
    expect(r.totalErrors).toBe(80);
    expect(r.rowErrors[0].row).toBe(2);
  });

  it("reports each missing column on row 1", () => {
    const r = errs(parseEventsCsv("date,customer_id,segment\n2026-01-05,C1,SMB"));
    expect(r.rowErrors.map((e) => [e.row, e.column])).toEqual([[1, "product"], [1, "country"], [1, "event_type"], [1, "amount"]]);
  });

  it("matches headers case-insensitively, any order, ignoring extras (AC-S5-6)", () => {
    const r = parseEventsCsv(" Amount ,EVENT_TYPE,Country,Product,SEGMENT, customer_id ,Date,Notes\n12.00,new,US,P,SMB,C1,2026-01-05,hello");
    expect(r.ok && r.rows[0]).toMatchObject({ customerId: "C1", amountCents: 1200, date: "2026-01-05" });
  });

  it("strips a BOM and skips blank lines but keeps row numbers", () => {
    const r = parseEventsCsv(`﻿${H}\n\n2026-01-05,C1,SMB,P,US,new,abc`);
    expect(errs(r).rowErrors[0].row).toBe(3);
    expect(parseEventsCsv(`﻿${H}\n${GOOD}\n`).ok).toBe(true);
  });

  it("rejects header-only, empty and over-row-cap files (AC-S5-5)", () => {
    expect(errs(parseEventsCsv(`${H}\n`)).message).toBe("The file has no data rows.");
    expect(errs(parseEventsCsv("")).message).toBe("The file has no data rows.");
    const big = errs(parseEventsCsv([H, ...Array.from({ length: MAX_ROWS + 1 }, () => GOOD)].join("\n")));
    expect(big.message).toBe("Files are limited to 150,000 rows.");
  });

  it("rejects an unclosed quote instead of swallowing the rest of the file", () => {
    expect(errs(parseEventsCsv(`${H}\n2026-01-05,"C1,SMB,P,US,new,1\n`)).message).toMatch(/never closed/);
  });

  it("stores formula-looking text verbatim, never evaluating it (AC-S5-7)", () => {
    const r = ok('2026-01-05,=SUM(A1),SMB,"@cmd, ""x""",US,new,1');
    expect(r.ok && r.rows[0]).toMatchObject({ customerId: "=SUM(A1)", product: '@cmd, "x"' });
    expect(ok("2026-01-05,+1,SMB,-2,US,new,-1").ok).toBe(false); // the amount is the only parsed-as-number cell
  });

  it("keeps Unicode, commas and quotes in names", () => {
    const r = ok('2026-01-05,C1,SMB,"Growth, ""Pro""",US,new,1', "2026-01-06,C2,SMB,Düsseldorf Bundle,DE,new,1");
    expect(r.ok && r.rows.map((x) => x.product)).toEqual(['Growth, "Pro"', "Düsseldorf Bundle"]);
  });

  it("summarizes rows, customers, range, first 10 and the churn warning", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")},C${i % 3},SMB,P,US,renewal,1`);
    const r = ok(...lines, "2025-12-31,GHOST,SMB,P,US,churn,");
    if (!r.ok) throw new Error("expected ok");
    expect(r.summary).toMatchObject({ rows: 13, customers: 4, dateFrom: "2025-12-31", dateTo: "2026-01-12", warnings: { churnWithoutCustomer: 1 } });
    expect(r.summary.sample).toHaveLength(10);
    expect(r.summary.sample[0]).toMatchObject({ date: "2026-01-01", event_type: "renewal", billing: "monthly" });
  });

  it("imports the generated sample CSV as it is, with annual rows and 6+ months (AC-S5-1)", () => {
    const r = parseEventsCsv(sampleCsv(new Date("2026-10-09T00:00:00Z")));
    if (!r.ok) throw new Error(JSON.stringify(r.rowErrors));
    expect(new Set(r.rows.map((x) => x.type))).toEqual(new Set(["trial", "new", "renewal", "churn"]));
    expect(r.rows.some((x) => x.billing === "annual")).toBe(true);
    expect(new Set(r.rows.map((x) => x.date.slice(0, 7))).size).toBeGreaterThanOrEqual(6);
    expect(r.rows.some((x) => x.product === 'Growth, "Pro"') && r.rows.some((x) => x.product === "Düsseldorf Bundle")).toBe(true);
    expect(r.summary.warnings.churnWithoutCustomer).toBe(0);
  });

  it("parses a 150k-row file quickly", () => {
    const t = Date.now();
    const r = parseEventsCsv([H, ...Array.from({ length: MAX_ROWS }, (_, i) => `2026-01-05,C${i},SMB,P,US,new,10`)].join("\n"));
    expect(r.ok).toBe(true);
    expect(Date.now() - t).toBeLessThan(5000);
  });

  it("stays linear on a very wide header (column lookup is not per cell)", () => {
    const t = Date.now();
    const r = parseEventsCsv(",".repeat(200_000) + H + "\n" + "x\n".repeat(2000));
    expect(r.ok).toBe(false);
    expect(Date.now() - t).toBeLessThan(1000); // was ~4.4 s when indexOf ran per cell
  });

  it("rejects a file of mostly blank lines without materialising every record", () => {
    const r = parseEventsCsv(H + "\n" + "\n".repeat(MAX_ROWS * 2 + 5));
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("limited to") });
  });
});
