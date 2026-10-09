import { DeltaPill } from "@/components/dashboard/delta-pill";
import { figureMoney, formatMoney, fmtPct } from "@/lib/format";
import type { Kpi } from "@/server/services/dashboard";

function display(k: Kpi, v: number | null) {
  if (v === null) return "n/a";
  if (k.kind === "money") return figureMoney(v);
  if (k.kind === "count") return v.toLocaleString("en-US");
  return fmtPct(v);
}

/**
 * The ledger strip: one joined surface, five cells divided by hairlines (gap-px over a border-coloured track,
 * so the rules persist at every breakpoint: 5 across, 3 + 2, then 2-column with the fifth cell spanning).
 */
export function KpiStrip({ kpis, prevLabel }: { kpis: Kpi[]; prevLabel: string }) {
  return (
    <ul className="surface grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-3 xl:grid-cols-5">
      {kpis.map((k) => (
        <li
          key={k.key}
          className="space-y-2 bg-card p-4 last:col-span-2 md:p-5 xl:last:col-span-1"
          aria-label={`${k.label}, compared with ${prevLabel}`}
        >
          <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
          <p
            data-numeric
            className="figure text-3xl"
            title={k.kind === "money" && k.current !== null ? formatMoney(k.current) : undefined}
          >
            {display(k, k.current)}
          </p>
          <DeltaPill change={k.change} kind={k.kind} goodWhenUp={k.goodWhenUp} />
          {k.kind === "rate" && (
            <p data-numeric className="text-body-sm text-muted-foreground">
              {display(k, k.previous)} <span aria-hidden>→</span>
              <span className="sr-only">to</span> {display(k, k.current)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
