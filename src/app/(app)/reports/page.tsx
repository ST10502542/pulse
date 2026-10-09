import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { LoadDemoButton } from "@/components/dashboard/load-demo-button";
import { BreakdownControls } from "@/components/reports/breakdown-controls";
import { BreakdownHeadline, BreakdownTable } from "@/components/reports/breakdown-table";
import { DrillBreadcrumb } from "@/components/reports/breadcrumb";
import { CustomerTable } from "@/components/reports/customer-table";
import { FilterChips } from "@/components/reports/filter-chips";
import { FocusResults } from "@/components/reports/focus-results";
import { ViewToggle } from "@/components/reports/view-toggle";
import { buttonVariants } from "@/components/ui/button";
import { parseReportParams, reportHref } from "@/lib/report-params";
import { requirePageCtx } from "@/server/context";
import { getBreakdown, getCustomerList } from "@/server/services/breakdown";

export const metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requirePageCtx();
  const p = parseReportParams(await searchParams); // junk in the URL falls back to defaults
  const now = new Date();
  const b = getBreakdown(ctx, p, now);

  if (!b.hasData) {
    return (
      <>
        <PageHeader title="Reports" />
        <EmptyState
          title="No data to report on yet"
          description="Load the demo dataset or import a CSV, then come back to break any number down."
          action={
            <>
              <LoadDemoButton hasData={false} isDemo={ctx.isDemo} />
              <Link href="/import" className={buttonVariants({ variant: "secondary" })}>
                Import CSV
              </Link>
            </>
          }
        />
      </>
    );
  }

  const list = !b.empty && p.view === "customers" ? getCustomerList(ctx, p, now) : null;
  return (
    <>
      <PageHeader title="Reports" description={`${b.period.label} vs ${b.period.prevLabel}`} />
      <FocusResults query={reportHref(p)} />
      <div className="space-y-4">
        <BreakdownControls params={p} />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <DrillBreadcrumb params={p} b={b} />
          <ViewToggle params={p} />
        </div>
        <FilterChips params={p} b={b} />
      </div>
      {b.empty ? (
        <EmptyState
          title="No data for this combination"
          description={b.filters.length > 0 ? "Nothing matches these filters in the selected periods." : "There is nothing to show for this metric in the selected periods."}
          action={
            b.filters.length > 0 ? (
              <Link href={reportHref({ metric: p.metric, dim: p.dim, period: p.period })} className={buttonVariants({ variant: "secondary" })}>
                Clear filters
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <BreakdownHeadline b={b} />
          {list ? <CustomerTable list={list} params={p} /> : <BreakdownTable b={b} params={p} />}
        </div>
      )}
    </>
  );
}
