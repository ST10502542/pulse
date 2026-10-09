"use client";

import { ChevronDownIcon, Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DIM_LABEL, hrefWith, METRIC_LABEL, PERIOD_LABEL } from "@/components/reports/labels";
import { DIMS, METRICS, type ReportParams } from "@/lib/report-params";

const PERIODS = ["1m", "3m", "12m"] as const;

function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted-foreground ${className ?? ""}`}>
      {label}
      <span className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="h-9 w-full appearance-none rounded-lg border border-input bg-card py-2 pr-8 pl-2.5 text-sm font-normal text-foreground outline-none transition-colors duration-(--dur-fast) hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background max-md:h-11"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      </span>
    </label>
  );
}

/** Metric, dimension and period. Changing one navigates (filters kept, sort and page reset), so every view is a shareable URL. */
export function BreakdownControls({ params }: { params: ReportParams }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (patch: Partial<ReportParams>) => start(() => router.push(hrefWith(params, patch), { scroll: false }));
  return (
    <div role="group" aria-label="Report controls" aria-busy={pending} className="flex flex-wrap items-end gap-3">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 sm:max-w-2xl sm:grid-cols-3">
        <Pick label="Metric" value={params.metric} options={METRICS.map((m) => ({ value: m, label: METRIC_LABEL[m] }))} onChange={(metric) => go({ metric })} />
        <Pick label="Break down by" value={params.dim} options={DIMS.map((d) => ({ value: d, label: DIM_LABEL[d] }))} onChange={(dim) => go({ dim, view: "breakdown" })} />
        <Pick label="Period" value={params.period} options={PERIODS.map((k) => ({ value: k, label: PERIOD_LABEL[k] }))} onChange={(period) => go({ period })} className="max-sm:col-span-2" />
      </div>
      <span role="status" className="flex h-9 items-center text-xs text-muted-foreground">
        {pending && (
          <>
            <Loader2Icon className="mr-1.5 size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            Updating
          </>
        )}
      </span>
    </div>
  );
}
