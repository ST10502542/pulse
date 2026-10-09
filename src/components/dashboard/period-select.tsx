"use client";

import { Loader2Icon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import type { PeriodKey } from "@/server/domain/period";

const OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: "1m", label: "Last month" },
  { key: "3m", label: "Last 3 months" },
  { key: "12m", label: "Last 12 months" },
];

/** Label that shows a spinner and the active thumb styles while its navigation is pending (slow server). */
function Label({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <>
      <span aria-hidden className={cn("absolute inset-0 rounded-md", pending && "bg-card shadow-card")} />
      <span className={cn("relative inline-flex items-center", pending && "text-foreground")}>
        {pending && <Loader2Icon className="mr-1 size-3 animate-spin motion-reduce:animate-none" aria-hidden />}
        {children}
        <span role="status" className="sr-only">{pending ? "Loading" : ""}</span>
      </span>
    </>
  );
}

/** Segmented control of three links. The period lives in the URL; other params are kept. */
export function PeriodSelect({ current }: { current: PeriodKey }) {
  const params = useSearchParams();
  const href = (key: PeriodKey) => {
    const next = new URLSearchParams(params);
    next.set("period", key);
    return `?${next}`;
  };
  return (
    <nav aria-label="Period" className="inline-flex h-8 items-center gap-0.5 max-md:h-11 rounded-lg bg-muted p-0.5 text-muted-foreground">
      {OPTIONS.map((o) => (
        <Link
          key={o.key}
          href={href(o.key)}
          scroll={false}
          aria-current={o.key === current ? "page" : undefined}
          className={cn(
            "relative inline-flex h-7 items-center rounded-md px-2 max-md:h-10 md:px-3 text-body-sm font-medium whitespace-nowrap transition-colors duration-(--dur-fast) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
            o.key === current && "bg-card text-foreground shadow-card",
          )}
        >
          <Label>{o.label}</Label>
        </Link>
      ))}
    </nav>
  );
}
