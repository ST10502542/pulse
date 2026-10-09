import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { LoadDemoButton } from "@/components/dashboard/load-demo-button";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { GenerateReportButton } from "@/components/reports/generate-report-button";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { requirePageCtx } from "@/server/context";
import { addDays } from "@/server/domain/dates";
import { weekPeriod } from "@/server/domain/period";
import { ensureLatestReportOutcome, listReports } from "@/server/services/reports";

export const metadata = { title: "Weekly reports" };
export const dynamic = "force-dynamic";

export default async function WeeklyReportsPage() {
  const ctx = await requirePageCtx();
  // Lazy generation: the first visit after a week closes creates that week's report (AC-S10-2).
  const outcome = ensureLatestReportOutcome(ctx, new Date());
  if (outcome.id === null) {
    const short = outcome.reason === "too_short";
    return (
      <>
        <PageHeader title="Weekly reports" />
        <EmptyState
          title={short ? "Pulse needs one full week of data" : "No data to report on yet"}
          description={
            short
              ? "Weekly reports cover a full Monday to Sunday week. Your data does not span one yet, so the first report appears once it does. You can also import more history."
              : "Weekly reports summarise a finished week. Load the demo dataset or import a CSV and the first one appears here."
          }
          action={
            <>
              {!short && <LoadDemoButton hasData={false} isDemo={ctx.isDemo} />}
              <Link href="/import" className={buttonVariants({ variant: short ? "default" : "secondary" })}>
                Import CSV
              </Link>
            </>
          }
        />
      </>
    );
  }
  const reports = listReports(ctx);
  return (
    <>
      <PageHeader
        title="Weekly reports"
        description="One report per Monday to Sunday week, newest first. A new one is created when the next full week of data is in."
        actions={ctx.isDemo ? undefined : <GenerateReportButton />}
      />
      <section aria-label="Archive" className="surface max-w-190 overflow-hidden">
        <ul className="divide-y">
          {reports.map((r) => (
            <li key={r.id}>
              <Link
                href={`/reports/weekly/${r.id}`}
                className="flex items-center gap-4 p-4 outline-none transition-colors duration-(--dur-fast) hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {weekPeriod(addDays(r.weekEnd, 1)).label}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">Generated {formatDateTime(r.generatedAt, ctx.timezone)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="sr-only">Revenue change</span>
                  <DeltaPill change={r.revenueChange} kind="money" goodWhenUp />
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
