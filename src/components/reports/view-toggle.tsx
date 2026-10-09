import Link from "next/link";
import { hrefWith } from "@/components/reports/labels";
import type { ReportParams } from "@/lib/report-params";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { view: "breakdown", label: "Breakdown" },
  { view: "customers", label: "Customers" },
] as const;

/** Segmented links between the grouped breakdown and the customer list for the same filters. */
export function ViewToggle({ params }: { params: ReportParams }) {
  return (
    <nav aria-label="View" className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-0.5 text-muted-foreground max-md:h-11">
      {OPTIONS.map((o) => (
        <Link
          key={o.view}
          href={hrefWith(params, { view: o.view })}
          aria-current={o.view === params.view ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center rounded-md px-3 text-body-sm font-medium whitespace-nowrap transition-colors duration-(--dur-fast) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none max-md:h-10",
            o.view === params.view && "bg-card text-foreground shadow-card",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
