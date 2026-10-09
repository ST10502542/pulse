import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { CountryList } from "@/components/dashboard/country-list";
import { DataBanner } from "@/components/dashboard/data-banner";
import { GeoMap } from "@/components/dashboard/geo-map";
import { KpiStrip } from "@/components/dashboard/kpi-strip";
import { LoadDemoButton } from "@/components/dashboard/load-demo-button";
import { PeriodSelect } from "@/components/dashboard/period-select";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { TopProducts } from "@/components/dashboard/top-products";
import { buttonVariants } from "@/components/ui/button";
import { requirePageCtx } from "@/server/context";
import { parsePeriodKey } from "@/server/domain/period";
import { getDashboard } from "@/server/services/dashboard";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requirePageCtx();
  const { period } = await searchParams;
  const d = getDashboard(ctx, parsePeriodKey(period), new Date());

  if (d.empty) {
    return (
      <>
        <PageHeader title={ctx.workspaceName} />
        <EmptyState
          title="No data yet"
          description="Load the demo dataset to explore Pulse, or import your own CSV."
          action={
            <>
              <LoadDemoButton hasData={false} isDemo={d.isDemo} />
              <Link href="/import" className={buttonVariants({ variant: "secondary" })}>
                Import CSV
              </Link>
            </>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={ctx.workspaceName}
        description={`${d.period.label} vs ${d.period.prevLabel}`}
        actions={
          <>
            <PeriodSelect current={d.period.key} />
            <LoadDemoButton hasData isDemo={d.isDemo} variant="outline" />
          </>
        }
      />
      {d.stale && d.dataEndsOn && <DataBanner dataEndsOn={d.dataEndsOn} />}
      <KpiStrip kpis={d.kpis} prevLabel={d.period.prevLabel} />
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <RevenueChart trend={d.trend} forecast={d.forecast} periodKey={d.period.key} />
        </div>
        <div className="min-w-0 xl:col-span-5">
          <TopProducts products={d.topProducts} periodLabel={d.period.label} />
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        {/* DOM order = visual order: the ranking (the accessible reading of the map) first, then the map; side by side at xl */}
        <div className="min-w-0 xl:col-span-5 xl:col-start-8 xl:row-start-1">
          <CountryList countries={d.countries} periodLabel={d.period.label} />
        </div>
        <div className="min-w-0 xl:col-span-7 xl:col-start-1 xl:row-start-1">
          <GeoMap countries={d.countries} periodLabel={d.period.label} />
        </div>
      </div>
    </>
  );
}
