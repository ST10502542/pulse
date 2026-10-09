import { TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { formatDate } from "@/lib/format";

/** Shown when the newest event is older than the latest complete month. */
export function DataBanner({ dataEndsOn }: { dataEndsOn: string }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
      <TriangleAlertIcon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <p>
        Your data ends on {formatDate(dataEndsOn)}.{" "}
        <Link href="/import" className="font-semibold underline underline-offset-4">
          Import newer data
        </Link>
      </p>
    </div>
  );
}
