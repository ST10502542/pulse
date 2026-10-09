import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function AppNotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="It may have been removed, or you may not have access to it."
      action={
        <Link href="/dashboard" className={buttonVariants()}>
          Back to dashboard
        </Link>
      }
    />
  );
}
