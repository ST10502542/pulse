"use client";

import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRunAction } from "@/hooks/use-run-action";
import { generateReportNow } from "@/server/actions/reports";

/** Rebuilds this week's report from current data (same report, new figures and timestamp: AC-S10-3). */
export function GenerateReportButton() {
  const { pending, run } = useRunAction();
  return (
    <Button disabled={pending} onClick={() => run(() => generateReportNow({}), { success: "Report updated" })}>
      {pending && <Loader2Icon className="animate-spin" />}
      {pending ? "Generating..." : "Generate now"}
    </Button>
  );
}
