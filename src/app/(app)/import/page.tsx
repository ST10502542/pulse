import { AlertTriangleIcon, DownloadIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ImportFlow } from "@/components/import/import-flow";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePageCtx } from "@/server/context";
import { BILLINGS, EVENT_TYPES, SEGMENTS } from "@/server/domain/metrics";
import { hasData } from "@/server/services/data";

export const metadata = { title: "Import" };
export const dynamic = "force-dynamic";

const COLUMNS: { name: string; required: string; allowed: string; example: string }[] = [
  { name: "date", required: "Yes", allowed: "YYYY-MM-DD, a real date from 2000 to 2100", example: "2026-03-14" },
  { name: "customer_id", required: "Yes", allowed: "Up to 64 characters", example: "C-1042" },
  { name: "segment", required: "Yes", allowed: SEGMENTS.join(", "), example: "SMB" },
  { name: "product", required: "Yes", allowed: "Up to 80 characters", example: "Growth" },
  { name: "country", required: "Yes", allowed: "Two-letter ISO country code", example: "US" },
  { name: "event_type", required: "Yes", allowed: EVENT_TYPES.join(", "), example: "new" },
  {
    name: "amount",
    required: "For new and renewal",
    allowed: "Dollars, up to 2 decimals, no currency symbol or thousands separator, at most 10000000.00. Empty or 0 for trial and churn.",
    example: "199.00",
  },
  {
    name: "billing",
    required: "No",
    allowed: `${BILLINGS.join(" or ")}. Empty means monthly. For annual, amount is the full yearly charge; MRR counts one twelfth of it.`,
    example: "annual",
  },
];

export default async function ImportPage() {
  const ctx = await requirePageCtx();
  const replaces = hasData(ctx);
  return (
    <>
      <PageHeader
        title="Import data"
        description="Upload your sales events as a CSV."
        actions={
          <a href="/api/sample-csv" download className={buttonVariants({ variant: "outline" })}>
            <DownloadIcon /> Download sample CSV
          </a>
        }
      />
      {ctx.isDemo ? (
        <section role="status" className="surface max-w-2xl p-5">
          <h2 className="text-base font-semibold">Import is not available in the demo</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            The demo workspace is shared, so its data cannot be replaced. Create your own workspace to import a CSV.
          </p>
        </section>
      ) : (
        <>
          {replaces && (
            <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              Importing replaces all existing data in this workspace. You will see a preview and be asked to confirm first.
            </p>
          )}
          <ImportFlow replaces={replaces} />
        </>
      )}
      <section aria-labelledby="format-title" className="surface p-4 md:p-5">
        <h2 id="format-title" className="text-base font-semibold">File format</h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          One row per event, with a header row. Column names are not case sensitive, order does not matter and extra columns are ignored. Up to
          150,000 rows and 10 MB. If any row is invalid, nothing is imported.
        </p>
        <Table className="mt-3">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-0">Column</TableHead>
              <TableHead>Required</TableHead>
              <TableHead>Allowed values</TableHead>
              <TableHead className="max-sm:hidden">Example</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COLUMNS.map((c) => (
              <TableRow key={c.name}>
                <TableCell className="pl-0 align-top font-mono text-body-sm">{c.name}</TableCell>
                <TableCell className="align-top whitespace-normal">{c.required}</TableCell>
                <TableCell className="align-top whitespace-normal">{c.allowed}</TableCell>
                <TableCell className="align-top font-mono text-body-sm max-sm:hidden">{c.example}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </>
  );
}
