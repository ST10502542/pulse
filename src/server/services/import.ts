import { parseEventsCsv, type PreviewSummary, type RowError } from "@/server/domain/csv";
import { AppError, forbidden } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { hasData, replaceEvents } from "@/server/services/data";
import type { Ctx } from "@/server/context";

export const MAX_BYTES = 10 * 1024 * 1024;

/** A 400 that also carries the row-numbered error list for the import page. */
export class ImportError extends AppError {
  constructor(message: string, public rowErrors: RowError[] = [], public totalErrors = rowErrors.length) {
    super("VALIDATION", message);
  }
}

async function readAndParse(ctx: Ctx, file: File) {
  if (ctx.isDemo) throw forbidden(); // AC-S5-8
  rateLimit(`import:${ctx.workspaceId}`, 10, 15 * 60_000);
  if (!file.name.toLowerCase().endsWith(".csv")) throw new ImportError("Upload a .csv file.");
  if (file.size < 1 || file.size > MAX_BYTES) throw new ImportError("CSV files must be between 1 byte and 10 MB.");
  const result = parseEventsCsv(await file.text());
  if (!result.ok) throw new ImportError(result.message, result.rowErrors, result.totalErrors);
  return result;
}

export async function previewImport(ctx: Ctx, file: File): Promise<PreviewSummary> {
  const { summary } = await readAndParse(ctx, file);
  return { ...summary, hasData: hasData(ctx) };
}

/** Stateless: parses the file again, then replaces the workspace's data in one transaction (prior data intact on failure). */
export async function commitImport(ctx: Ctx, file: File) {
  const { rows, summary } = await readAndParse(ctx, file);
  replaceEvents(ctx, rows);
  return summary;
}
