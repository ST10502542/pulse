"use client";

import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

// Never print error details to the user.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      title="Something went wrong loading this page."
      description="Nothing was changed. You can try again."
      action={<Button onClick={reset}>Retry</Button>}
    />
  );
}
