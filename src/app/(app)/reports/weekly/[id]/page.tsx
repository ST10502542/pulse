import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/reports/print-button";
import { WeeklyReport } from "@/components/reports/weekly-report";
import { buttonVariants } from "@/components/ui/button";
import { requirePageCtx } from "@/server/context";
import { AppError } from "@/server/errors";
import { getReport } from "@/server/services/reports";

export const metadata = { title: "Weekly report" };
export const dynamic = "force-dynamic";

export default async function WeeklyReportPage({ params }: PageProps<"/reports/weekly/[id]">) {
  const ctx = await requirePageCtx();
  const { id } = await params;
  let r;
  try {
    r = getReport(ctx, id);
  } catch (e) {
    // a foreign or unknown id looks exactly like a missing page (AC-S1-9)
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  return (
    <>
      <div className="flex max-w-190 flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/reports/weekly" className={buttonVariants({ variant: "ghost" })}>
          <ArrowLeftIcon />
          All weekly reports
        </Link>
        <PrintButton />
      </div>
      <WeeklyReport payload={r.payload} generatedAt={r.generatedAt} workspaceName={ctx.workspaceName} timezone={ctx.timezone} />
    </>
  );
}
