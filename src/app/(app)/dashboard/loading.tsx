import { Skeleton } from "@/components/ui/skeleton";

// Same shapes as the loaded page: header + period control, ledger strip, chart frame with faint gridlines, 6 table rows.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
        <Skeleton className="h-8 w-72 max-md:h-11" />
      </div>
      <div className="surface grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col bg-card p-4 last:col-span-2 md:p-5 xl:last:col-span-1">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-2 h-8 w-28" />
            <Skeleton className="mt-2 h-5 w-20" />
            <Skeleton className="-mx-4 -mb-4 mt-3 h-7 rounded-none md:-mx-5 md:-mb-5" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="surface p-4 md:p-5 lg:col-span-8">
          <Skeleton className="h-4 w-32" />
          <div className="mt-4 flex h-55 flex-col justify-between md:h-70">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="h-px bg-chart-grid" />
            ))}
          </div>
        </div>
        <div className="surface space-y-3 p-4 md:p-5 lg:col-span-4">
          <Skeleton className="h-4 w-28" />
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="surface space-y-3 p-4 md:p-5 xl:col-span-5 xl:col-start-8 xl:row-start-1">
          <Skeleton className="h-4 w-32" />
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
        <div className="surface p-4 md:p-5 xl:col-span-7 xl:col-start-1 xl:row-start-1">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-4 aspect-2/1 w-full" />
        </div>
      </div>
    </div>
  );
}
