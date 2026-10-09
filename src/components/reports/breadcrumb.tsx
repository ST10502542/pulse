import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { DIM_LABEL, hrefWith, METRIC_LABEL } from "@/components/reports/labels";
import type { ReportParams } from "@/lib/report-params";
import type { Breakdown } from "@/server/services/breakdown";

const link =
  "rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none";

/**
 * The drill path: metric, then each filter in the order it narrows the data, then the current level.
 * Each step links back to the view where the next filter was chosen, so "back" lands on the sibling list.
 */
export function DrillBreadcrumb({ params, b }: { params: ReportParams; b: Breakdown }) {
  const clear = { segment: undefined, product: undefined, country: undefined, view: "breakdown" as const };
  const kept = (n: number) => Object.fromEntries(b.filters.slice(0, n).map((f) => [f.key, f.value]));
  const steps = [
    { label: METRIC_LABEL[params.metric], href: hrefWith(params, { ...clear, dim: b.filters[0]?.key ?? params.dim }) },
    ...b.filters.map((f, i) => ({
      label: f.label,
      href: hrefWith(params, { ...clear, ...kept(i + 1), dim: b.filters[i + 1]?.key ?? params.dim }),
    })),
  ];
  const here = params.view === "customers" ? "Customers" : `By ${DIM_LABEL[params.dim].toLowerCase()}`;
  return (
    <nav aria-label="Drill path">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-body-sm text-muted-foreground">
        {steps.map((s, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <Link href={s.href} className={link}>
              {s.label}
            </Link>
            <ChevronRightIcon className="size-3.5" aria-hidden />
          </li>
        ))}
        <li aria-current="page" className="font-medium text-foreground">
          {here}
        </li>
      </ol>
    </nav>
  );
}
