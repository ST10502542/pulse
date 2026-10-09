import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";

// Catches unmatched URLs outside the (app) group, where (app)/not-found.tsx does not apply.
export default function RootNotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-background p-4">
      <EmptyState
        title="Page not found"
        description="It may have been removed, or the address may be mistyped."
        action={
          <Link href="/dashboard" className={buttonVariants()}>
            Back to dashboard
          </Link>
        }
      />
    </main>
  );
}
