import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-8">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}
