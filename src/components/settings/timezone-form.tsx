"use client";

import { Loader2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRunAction } from "@/hooks/use-run-action";
import { updateTimezone } from "@/server/actions/settings";

/** Native select: ~400 zones is a long list, and the platform control handles type-ahead and mobile pickers. */
export function TimezoneForm({ current, zones, disabled }: { current: string; zones: string[]; disabled: boolean }) {
  const [value, setValue] = useState(current);
  const { pending, run } = useRunAction();
  const select = useRef<HTMLSelectElement>(null);
  const saved = useRef(false);
  // Save disables itself once saved (value === current), which would drop focus to <body>; the select is enabled again after the transition.
  useEffect(() => {
    if (!pending && saved.current) {
      saved.current = false;
      select.current?.focus();
    }
  }, [pending]);
  const options = zones.includes(current) ? zones : [current, ...zones]; // a signup-time alias outside the list stays selectable
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateTimezone({ timezone: value }), { success: "Time zone updated", onOk: () => (saved.current = true) });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="timezone">Time zone</Label>
        <select
          id="timezone"
          ref={select}
          aria-describedby="timezone-hint"
          name="timezone"
          value={value}
          disabled={disabled || pending}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 w-full max-w-sm rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        >
          {options.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <p id="timezone-hint" className="text-xs text-muted-foreground">
          {disabled
            ? "The shared demo workspace uses a fixed time zone."
            : "Sets what counts as today, so the latest complete month and the stale-data notice follow your local calendar. Event dates are not changed."}
        </p>
      </div>
      <Button type="submit" disabled={disabled || pending || value === current}>
        {pending && <Loader2Icon className="animate-spin motion-reduce:animate-none" />}
        {pending ? "Saving..." : "Save time zone"}
      </Button>
    </form>
  );
}
