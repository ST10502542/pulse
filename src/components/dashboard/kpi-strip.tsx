"use client";

import Link from "next/link";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { monthLabel } from "@/components/dashboard/chart-data";
import { Sparkline } from "@/components/dashboard/sparkline";
import { useCountUp } from "@/hooks/use-count-up";
import { cn } from "@/lib/utils";
import { figureMoney, formatMoney, fmtPct } from "@/lib/format";
import type { Kpi } from "@/server/services/dashboard";

function display(k: Kpi, v: number | null) {
  if (v === null) return "n/a";
  if (k.kind === "money") return figureMoney(Math.round(v));
  if (k.kind === "count") return Math.round(v).toLocaleString("en-US");
  return fmtPct(v);
}

function Cell({ k, prevShortLabel }: { k: Kpi; prevShortLabel: string }) {
  const animated = useCountUp(k.current);
  const inner = (
    <>
      <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
      <p
        data-numeric
        className="figure mt-2 text-3xl"
        title={k.kind === "money" && k.current !== null ? formatMoney(k.current) : undefined}
      >
        {/* the count-up is decoration; assistive tech and tests read the final value */}
        <span aria-hidden>{display(k, animated)}</span>
        <span className="sr-only">{display(k, k.current)}</span>
      </p>
      <div className="mt-2 flex flex-col items-start gap-2">
        <DeltaPill change={k.change} kind={k.kind} goodWhenUp={k.goodWhenUp} />
        {k.kind === "rate" ? (
          k.previous !== null && (
            <p data-numeric className="text-body-sm text-muted-foreground">
              {display(k, k.previous)} <span aria-hidden>→</span>
              <span className="sr-only">to</span> {display(k, k.current)}
            </p>
          )
        ) : (
          <p data-numeric className="text-body-sm text-muted-foreground">
            {k.previous === null ? "No earlier data" : `${display(k, k.previous)} in ${prevShortLabel}`}
          </p>
        )}
      </div>
      <div className="mt-auto -mx-4 -mb-4 pt-3 md:-mx-5 md:-mb-5">
        <Sparkline values={k.spark.map((s) => s.value)} />
        <ul className="sr-only" aria-label={`${k.label}, last 12 months`}>
          {k.spark.map((s) => (
            <li key={s.month}>
              {monthLabel(s.month)}: {display(k, s.value)}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
  const box = "flex h-full flex-col p-4 md:p-5";
  // Cells become links once the drill-down exists (href is "" until then).
  return k.href ? (
    <Link
      href={k.href}
      className={cn(
        box,
        "transition-colors duration-(--dur-fast) hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none",
      )}
    >
      {inner}
    </Link>
  ) : (
    <div className={box}>{inner}</div>
  );
}

/**
 * The ledger strip: one joined surface, five cells divided by hairlines (gap-px over a border-coloured track,
 * so the rules persist at every breakpoint: 5 across, 3 + 2, then 2-column with the fifth cell spanning).
 */
export function KpiStrip({ kpis, prevLabel }: { kpis: Kpi[]; prevLabel: string }) {
  // "Sep 28 to Oct 4, 2026" is too long for a cell line; the comparison line says "vs previous period" for ranges
  const prevShortLabel = prevLabel.includes(" to ") ? "previous period" : prevLabel;
  return (
    <ul className="surface grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-3 xl:grid-cols-5">
      {kpis.map((k) => (
        <li key={k.key} className="bg-card last:col-span-2 xl:last:col-span-1" aria-label={`${k.label}, compared with ${prevLabel}`}>
          <Cell k={k} prevShortLabel={prevShortLabel} />
        </li>
      ))}
    </ul>
  );
}
