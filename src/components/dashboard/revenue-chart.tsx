"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { buildTrendRows, monthLabel, monthTick, PERIOD_MONTHS, type TrendRow } from "@/components/dashboard/chart-data";
import { ChartContainer } from "@/components/ui/chart";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { compactMoney, figureMoney, fmtChange, formatMoney } from "@/lib/format";
import { reportHref, type ReportParams } from "@/lib/report-params";
import type { DashboardData } from "@/server/services/dashboard";

const AXIS = { fill: "var(--chart-axis)", fontSize: 12 };

function TooltipCard({ active, payload }: { active?: boolean; payload?: readonly { payload?: TrendRow }[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-pop">
      <p className="text-xs font-medium text-muted-foreground">{monthLabel(row.month)}</p>
      <p data-numeric className="mt-1 text-body-sm font-medium">
        {row.isForecast ? `Forecast ${figureMoney(row.forecast ?? 0)}` : `Revenue ${formatMoney(row.actual ?? 0)}`}
      </p>
      {!row.isForecast && row.vsPrev !== null && row.prevMonth && (
        <p data-numeric className="text-xs text-muted-foreground">
          {fmtChange(row.vsPrev)} vs {monthLabel(row.prevMonth).slice(0, 3)}
        </p>
      )}
      {row.isForecast && row.band && (
        <p data-numeric className="text-xs text-muted-foreground">
          Range {figureMoney(row.band[0])} to {figureMoney(row.band[1])}
        </p>
      )}
    </div>
  );
}

function Swatch({ dashed, band }: { dashed?: boolean; band?: boolean }) {
  return (
    <span
      aria-hidden
      className={
        band
          ? "h-2 w-4 rounded-sm bg-chart-1/15"
          : dashed
            ? "w-4 border-t-2 border-dashed border-chart-1"
            : "w-4 border-t-2 border-chart-1"
      }
    />
  );
}

/**
 * Monthly revenue for the last 12 complete months plus the 3-month forecast with its 95% range.
 * A figure with a visible legend, direct "Forecast" label and an sr-only data table.
 */
export function RevenueChart({ trend, forecast, periodKey }: Pick<DashboardData, "trend" | "forecast"> & { periodKey: string }) {
  const router = useRouter();
  const gid = useId().replace(/\W/g, "");
  const reduced = useReducedMotion();
  const rows = buildTrendRows(trend, forecast);
  const lastActual = trend.at(-1)?.month;
  const span = periodKey in PERIOD_MONTHS ? PERIOD_MONTHS[periodKey as keyof typeof PERIOD_MONTHS] : 0;
  const periodStart = span > 0 && trend.length > span ? trend[trend.length - Math.max(span, 2)].month : undefined;
  const drill = reportHref({ metric: "revenue", dim: "segment", period: periodKey as ReportParams["period"] });
  const animate = { isAnimationActive: !reduced, animationDuration: 500, animationEasing: "ease-out" as const };

  return (
    <figure aria-labelledby={`${gid}-t`} className="surface flex h-full flex-col p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 id={`${gid}-t`} className="text-sm font-semibold">
          Revenue trend
        </h2>
        <Link href={drill} className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none">
          Break down revenue
        </Link>
        <ul className="flex items-center gap-4 text-xs font-medium text-muted-foreground">
          <li className="flex items-center gap-2">
            <Swatch />
            Actual
          </li>
          {forecast.ok && (
            <>
              <li className="flex items-center gap-2">
                <Swatch dashed />
                Forecast
              </li>
              <li className="flex items-center gap-2">
                <Swatch band />
                95% range
              </li>
            </>
          )}
        </ul>
      </div>
      <figcaption className="sr-only">
        Monthly revenue for the last {trend.length} complete months{forecast.ok ? ", followed by a 3 month forecast with its 95% range" : ""}.
      </figcaption>

      {rows.length === 0 ? (
        <p className="mt-4 flex h-55 items-center text-sm text-muted-foreground md:h-70">
          No complete months yet. The trend appears after the first full month of data.
        </p>
      ) : (
        <>
          <ChartContainer
            config={{ actual: { label: "Revenue", color: "var(--chart-1)" } }}
            className="mt-4 aspect-auto min-h-55 w-full flex-1 justify-start md:min-h-70 [&_.recharts-surface:focus-visible]:outline-2 [&_.recharts-surface:focus-visible]:outline-solid [&_.recharts-surface:focus-visible]:outline-offset-2 [&_.recharts-surface:focus-visible]:outline-ring"
            initialDimension={{ width: 640, height: 280 }}
          >
            <ComposedChart
              data={rows}
              margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
              accessibilityLayer
              className="cursor-pointer"
              onClick={(s) => {
                const row = rows[Number(s.activeIndex)];
                if (row && !row.isForecast) router.push(drill); // the link above is the keyboard path
              }}
            >
              <defs>
                <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis
                dataKey="month"
                tickFormatter={(m: string, i: number) => monthTick(m, i === 0)}
                tick={AXIS}
                tickLine={false}
                axisLine={{ stroke: "var(--chart-grid)" }}
                interval={rows.length <= 6 ? 0 : "equidistantPreserveStart"}
                minTickGap={8}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={compactMoney}
                tick={AXIS}
                tickLine={false}
                axisLine={false}
                tickCount={5}
                domain={[0, "auto"]}
                width={56}
              />
              {periodStart && lastActual && <ReferenceArea x1={periodStart} x2={lastActual} fill="var(--muted)" fillOpacity={0.6} ifOverflow="visible" />}
              {forecast.ok && (
                <Area dataKey="band" stroke="none" fill="var(--chart-1)" fillOpacity={0.12} activeDot={false} legendType="none" {...animate} />
              )}
              <Area
                dataKey="actual"
                type="linear"
                stroke="var(--chart-1)"
                strokeWidth={2}
                strokeLinejoin="round"
                fill={`url(#${gid}-fill)`}
                dot={false}
                activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--card)", strokeWidth: 2 }}
                {...animate}
              />
              {forecast.ok && (
                <Line
                  dataKey="forecast"
                  type="linear"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--card)", strokeWidth: 2 }}
                  {...animate}
                />
              )}
              {forecast.ok && lastActual && (
                <ReferenceLine
                  x={lastActual}
                  stroke="var(--chart-axis)"
                  strokeDasharray="4 4"
                  label={{ value: "Forecast", position: "insideTopRight", ...AXIS, fontWeight: 500 }}
                />
              )}
              <Tooltip cursor={{ stroke: "var(--chart-axis)", strokeWidth: 1 }} content={TooltipCard} isAnimationActive={false} />
            </ComposedChart>
          </ChartContainer>

          <div className="sr-only">
          <table>
            <caption>Monthly revenue and forecast</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Revenue</th>
                <th scope="col">Forecast</th>
                <th scope="col">Forecast range</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month}>
                  <th scope="row">{monthLabel(r.month)}</th>
                  <td>{r.actual === null ? "n/a" : formatMoney(r.actual)}</td>
                  <td>{r.isForecast && r.forecast !== null ? formatMoney(r.forecast) : "n/a"}</td>
                  <td>{r.isForecast && r.band ? `${formatMoney(r.band[0])} to ${formatMoney(r.band[1])}` : "n/a"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        {forecast.ok ? "Forecast is a projection from past months. The shaded band is the 95% range." : forecast.reason}
      </p>
    </figure>
  );
}
