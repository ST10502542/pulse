import { XIcon } from "lucide-react";
import Link from "next/link";
import { hrefWith, PERIOD_LABEL } from "@/components/reports/labels";
import type { ReportParams } from "@/lib/report-params";
import type { Breakdown } from "@/server/services/breakdown";

/** Active filters. The whole chip is the remove link. The period shows only when it is not the default. */
export function FilterChips({ params, b }: { params: ReportParams; b: Breakdown }) {
  const chips = [
    ...b.filters.map((f) => ({ key: f.key, text: f.label, href: f.removeHref })),
    ...(params.period !== "1m" ? [{ key: "period", text: `Period: ${PERIOD_LABEL[params.period]}`, href: hrefWith(params, { period: "1m", view: params.view }) }] : []),
  ];
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <li key={c.key}>
          <Link
            href={c.href}
            aria-label={`Remove filter ${c.text}`}
            className="inline-flex h-7 items-center gap-1.5 rounded-sm bg-secondary pr-1.5 pl-2.5 text-body-sm font-medium text-secondary-foreground transition-colors duration-(--dur-fast) hover:bg-muted max-md:h-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
          >
            {c.text}
            <XIcon className="size-3.5 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          </Link>
        </li>
      ))}
      {b.filters.length > 0 && (
        <li>
          <Link
            href={hrefWith(params, { segment: undefined, product: undefined, country: undefined })}
            className="rounded-sm px-1 text-body-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:inline-flex max-md:h-10 max-md:items-center"
          >
            Clear filters
          </Link>
        </li>
      )}
    </ul>
  );
}
