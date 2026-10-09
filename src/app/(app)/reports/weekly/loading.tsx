import { Skeleton } from "@/components/ui/skeleton";

// Same shapes as the loaded page: header, then archive rows. Also covers a report detail while it loads.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading weekly reports" className="space-y-8">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="surface max-w-190 space-y-3 p-4 md:p-5">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
