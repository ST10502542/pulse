import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, ChevronsUpDownIcon } from "lucide-react";
import Link from "next/link";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { DIM_LABEL, fmtRate, fmtValue, goodWhenUp, isSnapshotByMonth, METRIC_LABEL } from "@/components/reports/labels";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { figureMoney } from "@/lib/format";
import { reportHref, type ReportParams } from "@/lib/report-params";
import type { Breakdown } from "@/server/services/breakdown";

const VALUE_HEAD: Record<ReportParams["metric"], string> = {
  revenue: "Revenue",
  mrr: "MRR",
  customers: "Customers",
  churn: "Churned",
  acquisition: "New customers",
};
const SORTABLE = new Set(["label", "current", "previous", "change", "rate"]);

/** Below sm, money shows compact (figureMoney) so the Change pill fits at 360; counts are already short. */
function Val({ unit, v }: { unit: Breakdown["unit"]; v: number }) {
  if (unit !== "money") return <>{fmtValue(unit, v)}</>;
  return (
    <>
      <span className="sm:hidden">{figureMoney(v)}</span>
      <span className="max-sm:hidden">{fmtValue(unit, v)}</span>
    </>
  );
}

/** The one number this view adds up to. Churn leads with the rate (the dashboard KPI) and keeps the count beside it. */
export function BreakdownHeadline({ b }: { b: Breakdown }) {
  const { headline: h, metric } = b;
  const isRate = metric === "churn" && h.rate !== undefined;
  const avg = metric === "churn" && b.period.key !== "1m";
  return (
    <section aria-label="Headline" className="surface flex flex-wrap items-end justify-start gap-x-6 gap-y-4 p-4 md:p-5">
      <div>
        <p className="text-xs font-medium text-muted-foreground">
          {metric === "churn" ? (avg ? "Churn (avg / mo)" : "Churn") : METRIC_LABEL[metric]}, {b.period.label}
        </p>
        <p data-numeric className="figure mt-2 text-3xl md:text-figure-xl">
          {isRate ? fmtRate(h.rate!.current) : fmtValue(b.unit, h.current)}
        </p>
      </div>
      <div className="flex flex-col items-start gap-2">
        <DeltaPill change={isRate ? h.rate!.change : h.change} kind={isRate ? "rate" : b.unit === "money" ? "money" : "count"} goodWhenUp={goodWhenUp(metric)} />
        <p data-numeric className="text-body-sm text-muted-foreground">
          {isRate
            ? `${fmtRate(h.rate!.previous)} in ${b.period.prevLabel}. ${fmtValue(b.unit, h.current)} churned vs ${fmtValue(b.unit, h.previous)}`
            : `${fmtValue(b.unit, h.previous)} in ${b.period.prevLabel}`}
        </p>
      </div>
    </section>
  );
}

export function SortHead({ id, label, params, active, dir, align = "right", sortable = true, className = "" }: {
  id: string;
  label: string;
  params: ReportParams;
  active: boolean;
  dir: "asc" | "desc";
  align?: "left" | "right";
  sortable?: boolean;
  className?: string;
}) {
  const next = active ? (dir === "asc" ? "desc" : "asc") : id === "label" ? "asc" : "desc";
  const Icon = !active ? ChevronsUpDownIcon : dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <TableHead aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : sortable ? "none" : undefined} className={`${align === "right" ? "px-2 text-right" : "px-0 text-left"} ${className}`}>
      {sortable ? (
        <Link
          href={reportHref({ ...params, sort: id, dir: next, page: 1 })}
          className="inline-flex h-8 items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {label}
          <Icon className={active ? "size-3.5 text-foreground" : "size-3.5 opacity-50"} strokeWidth={1.75} aria-hidden />
        </Link>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      )}
    </TableHead>
  );
}

/** Rows add up to the headline. Each group row is a link to the next level; month rows are not. */
export function BreakdownTable({ b, params }: { b: Breakdown; params: ReportParams }) {
  const isChurn = b.metric === "churn";
  const byMonth = b.dim === "month";
  const sort = params.sort && SORTABLE.has(params.sort) && !(byMonth && params.sort === "label") ? params.sort : byMonth ? undefined : "current";
  const dir = params.sort && sort === params.sort ? params.dir : "desc";
  const max = Math.max(0, ...b.rows.map((r) => r.current));
  const good = goodWhenUp(b.metric);
  const kind = b.unit === "money" ? "money" : "count";
  const nextLabel = b.nextDim === "customers" ? "customers" : DIM_LABEL[b.nextDim].toLowerCase();
  const head = (id: string, label: string, extra?: { align?: "left" | "right"; sortable?: boolean; className?: string }) => (
    <SortHead id={id} label={label} params={params} active={sort === id} dir={dir} {...extra} />
  );

  return (
    <section aria-labelledby="breakdown-title" className="surface p-4 md:p-5">
      <h2 id="breakdown-title" tabIndex={-1} className="text-sm font-semibold outline-none">
        {METRIC_LABEL[b.metric]} by {DIM_LABEL[b.dim].toLowerCase()}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {b.period.label} compared with {b.period.prevLabel}
        {b.rows.some((r) => r.href) && ". Select a row to see it by " + nextLabel}
      </p>
      <Table className="mt-3">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head("label", DIM_LABEL[b.dim], { align: "left", sortable: !byMonth })}
            {head("current", VALUE_HEAD[b.metric])}
            {head("previous", "Previous", { className: "max-sm:hidden" })}
            {head("change", "Change")}
            {isChurn && head("rate", b.period.key === "1m" ? "Churn rate" : "Churn rate (avg / mo)", { className: "max-sm:hidden" })}
            <TableHead className="w-6 px-0 max-sm:hidden">
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {b.rows.map((r) => (
            <TableRow key={r.key} className="relative hover:bg-muted/50">
              <TableCell className="min-w-20 py-2 pr-2 pl-0 whitespace-normal sm:min-w-32 sm:pr-3">
                {r.href ? (
                  <Link
                    href={r.href}
                    className="font-medium underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                  >
                    {r.label}
                    <span className="sr-only">, see by {nextLabel}</span>
                  </Link>
                ) : (
                  <span className="font-medium">{r.label}</span>
                )}
                <span aria-hidden className="mt-1 block h-1 w-full max-w-32">
                  {max > 0 && <span className="block h-1 rounded-sm bg-chart-1" style={{ width: `${Math.max(2, (r.current / max) * 100)}%` }} />}
                </span>
                {isChurn && r.rate && (
                  <span data-numeric className="mt-1 block text-xs text-muted-foreground sm:hidden">
                    Rate {fmtRate(r.rate.current)}
                  </span>
                )}
              </TableCell>
              <TableCell data-numeric className="px-2 text-right align-top font-medium">
                <span className="inline-block py-2" title={b.unit === "money" ? fmtValue(b.unit, r.current) : undefined}>
                  <Val unit={b.unit} v={r.current} />
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground sm:hidden">
                    was <Val unit={b.unit} v={r.previous} />
                  </span>
                </span>
              </TableCell>
              <TableCell data-numeric className="px-2 text-right align-top text-muted-foreground max-sm:hidden">
                <span className="inline-block py-2">{fmtValue(b.unit, r.previous)}</span>
              </TableCell>
              <TableCell className="px-2 text-right align-top">
                <span className="inline-block py-2">
                  <DeltaPill change={r.change} kind={kind} goodWhenUp={good} />
                </span>
              </TableCell>
              {isChurn && (
                <TableCell data-numeric className="px-2 text-right align-top max-sm:hidden">
                  <span className="inline-flex items-center gap-2 py-2">
                    {fmtRate(r.rate?.current ?? null)}
                    <DeltaPill change={r.rate?.change ?? null} kind="rate" goodWhenUp={false} />
                  </span>
                </TableCell>
              )}
              <TableCell className="w-6 px-0 align-top max-sm:hidden">
                {r.href && <ChevronRightIcon className="mt-2.5 size-4 text-muted-foreground" aria-hidden />}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        {!isSnapshotByMonth(b) && (
          <TableFooter className="border-t bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableCell className="py-2.5 pl-0 font-semibold">Total</TableCell>
              <TableCell data-numeric className="px-2 text-right font-semibold">
                <Val unit={b.unit} v={b.headline.current} />
              </TableCell>
              <TableCell data-numeric className="px-2 text-right text-muted-foreground max-sm:hidden">
                {fmtValue(b.unit, b.headline.previous)}
              </TableCell>
              <TableCell className="px-2 text-right">
                <DeltaPill change={b.headline.change} kind={kind} goodWhenUp={good} />
              </TableCell>
              {isChurn && (
                <TableCell data-numeric className="px-2 text-right font-semibold max-sm:hidden">
                  {fmtRate(b.headline.rate?.current ?? null)}
                </TableCell>
              )}
              <TableCell className="px-0 max-sm:hidden" />
            </TableRow>
          </TableFooter>
        )}
      </Table>
      {isSnapshotByMonth(b) && (
        <p className="mt-3 text-xs text-muted-foreground">
          Each month shows its month-end position, so months do not add up. The last month matches the headline.
        </p>
      )}
    </section>
  );
}
