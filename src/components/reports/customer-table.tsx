import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { SortHead } from "@/components/reports/breakdown-table";
import { fmtValue, METRIC_LABEL } from "@/components/reports/labels";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { countryName } from "@/lib/countries";
import { figureMoney, formatMoney } from "@/lib/format";
import { reportHref, type ReportParams } from "@/lib/report-params";
import { cn } from "@/lib/utils";
import { PAGE_SIZE, type CustomerList } from "@/server/services/breakdown";

const COLUMNS = ["customerId", "segment", "product", "country", "mrr", "status", "value"] as const;
const VALUE_HEAD: Partial<Record<ReportParams["metric"], string>> = { revenue: "Revenue", acquisition: "Acquisitions", churn: "Churn events" };

const pageLink =
  "inline-flex h-8 items-center gap-1 rounded-lg border border-input bg-card px-2.5 text-body-sm font-medium transition-colors duration-(--dur-fast) hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none max-md:h-11";

/** The lowest level: one row per customer contributing to the headline under the current filters. */
export function CustomerTable({ list, params }: { list: CustomerList; params: ReportParams }) {
  const sort = params.sort && (COLUMNS as readonly string[]).includes(params.sort) ? params.sort : "value";
  const dir = params.sort === sort ? params.dir : "desc";
  const valueHead = VALUE_HEAD[list.metric]; // mrr and customers: the MRR column already says it
  const head = (id: (typeof COLUMNS)[number], label: string, align: "left" | "right" = "left", className?: string) => (
    <SortHead id={id} label={label} params={params} active={sort === id} dir={dir} align={align} className={className} />
  );
  const first = (list.page - 1) * PAGE_SIZE + 1;
  const last = first + list.rows.length - 1;
  const at = (page: number) => reportHref({ ...params, page });

  return (
    <section aria-labelledby="customers-title" className="surface p-4 md:p-5">
      <h2 id="customers-title" tabIndex={-1} className="text-sm font-semibold outline-none">
        {METRIC_LABEL[list.metric]}: customers
      </h2>
      <p data-numeric className="mt-0.5 text-xs text-muted-foreground">
        {list.total.toLocaleString("en-US")} {list.total === 1 ? "customer" : "customers"} in {list.period.label}
        {list.total > 0 && `, showing ${first} to ${last}`}
      </p>
      <Table className="mt-3">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head("customerId", "Customer")}
            {head("segment", "Segment", "left", "max-md:hidden")}
            {head("product", "Product", "left", "max-md:hidden")}
            {head("country", "Country", "left", "max-md:hidden")}
            {head("mrr", "MRR", "right", valueHead ? "max-sm:hidden" : undefined)}
            {head("status", "Status", "left", "pl-3 max-sm:hidden")}
            {valueHead && head("value", valueHead, "right")}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.rows.map((r) => (
            <TableRow key={r.customerId}>
              <TableCell className="min-w-28 pr-3 pl-0 whitespace-normal">
                <span className="font-mono text-body-sm whitespace-nowrap">{r.customerId}</span>
                {/* below md the dimensions live here, minus any already pinned by a filter; below sm so does status */}
                <span className="block text-xs text-muted-foreground sm:hidden">{r.status}</span>
                <span className="block text-xs text-muted-foreground md:hidden">
                  {[!params.segment && r.segment, !params.product && r.product, !params.country && countryName(r.country)].filter(Boolean).join(", ")}
                </span>
              </TableCell>
              <TableCell className="pr-3 pl-0 max-md:hidden">{r.segment}</TableCell>
              <TableCell className="pr-3 pl-0 max-md:hidden">{r.product}</TableCell>
              <TableCell className="pr-3 pl-0 max-md:hidden">{countryName(r.country)}</TableCell>
              <TableCell data-numeric title={formatMoney(r.mrrCents)} className={cn("px-2 text-right", valueHead && "max-sm:hidden")}>
                <span className="sm:hidden">{figureMoney(r.mrrCents)}</span>
                <span className="max-sm:hidden">{formatMoney(r.mrrCents)}</span>
              </TableCell>
              <TableCell className="px-3 max-sm:hidden">
                <span
                  className={cn(
                    "inline-flex h-5 items-center rounded-sm px-1.5 text-body-sm font-medium",
                    r.status === "Active" ? "bg-positive-soft text-positive" : "bg-muted text-muted-foreground",
                  )}
                >
                  {r.status}
                </span>
              </TableCell>
              {valueHead && (
                <TableCell data-numeric className="px-2 text-right font-medium">
                  {list.unit === "money" ? (
                    <>
                      <span className="sm:hidden">{figureMoney(r.value)}</span>
                      <span className="max-sm:hidden">{fmtValue(list.unit, r.value)}</span>
                    </>
                  ) : (
                    fmtValue(list.unit, r.value)
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {list.pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-end gap-3">
          <p data-numeric className="text-body-sm text-muted-foreground">
            Page {list.page} of {list.pageCount}
          </p>
          {list.page > 1 ? (
            <Link href={at(list.page - 1)} className={pageLink}>
              <ChevronLeftIcon className="size-4" aria-hidden />
              Previous
            </Link>
          ) : null}
          {list.page < list.pageCount ? (
            <Link href={at(list.page + 1)} className={pageLink}>
              Next
              <ChevronRightIcon className="size-4" aria-hidden />
            </Link>
          ) : null}
        </nav>
      )}
    </section>
  );
}
