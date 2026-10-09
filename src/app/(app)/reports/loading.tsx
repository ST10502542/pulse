import { Skeleton } from "@/components/ui/skeleton";

// Same shapes as the loaded page: header, three controls, breadcrumb row, headline tile, table rows.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading reports" className="space-y-8">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="space-y-4">
        <div className="grid gap-3 sm:max-w-2xl sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
        <Skeleton className="h-8 w-72" />
      </div>
      <div className="space-y-4">
        <div className="surface p-4 md:p-5">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="mt-3 h-12 w-64" />
        </div>
        <div className="surface space-y-3 p-4 md:p-5">
          <Skeleton className="h-4 w-48" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
