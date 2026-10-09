import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-8">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-40" />
      </div>
      {/* same shape as the ledger strip: joined cells divided by hairlines */}
      <div className="surface grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-3 bg-card p-4 last:col-span-2 md:p-5 xl:last:col-span-1">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
