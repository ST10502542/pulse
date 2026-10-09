"use client";

import { Loader2Icon } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useRunAction } from "@/hooks/use-run-action";
import { loadDemoData } from "@/server/actions/data";

/** Fills the workspace with the demo dataset. Hidden in the shared demo (AC-S2-5); asks first when data exists (AC-S2-1). */
export function LoadDemoButton({
  hasData,
  isDemo,
  variant = "default",
}: {
  hasData: boolean;
  isDemo: boolean;
  variant?: "default" | "outline";
}) {
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useRunAction();
  if (isDemo) return null;
  const load = () =>
    run(() => loadDemoData({}), { success: "Demo data loaded", onOk: () => setConfirming(false) });
  return (
    <>
      <Button variant={variant} disabled={pending} onClick={hasData ? () => setConfirming(true) : load}>
        {pending && <Loader2Icon className="animate-spin" />}
        {pending ? "Loading..." : "Load demo data"}
      </Button>
      {hasData && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title="Replace all data?"
          description="This replaces all data in this workspace with the demo dataset."
          confirmLabel="Replace data"
          pending={pending}
          onConfirm={load}
        />
      )}
    </>
  );
}
