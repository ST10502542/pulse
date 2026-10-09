"use client";

import { usePathname } from "next/navigation";

// Later slices append their routes here (same order as the sidebar).
const TITLES: [prefix: string, title: string][] = [
  ["/reports/weekly", "Weekly reports"],
  ["/reports", "Reports"],
  ["/import", "Import"],
  ["/settings", "Settings"],
];

/** Current section name in the top bar. */
export function HeaderTitle() {
  const pathname = usePathname();
  const title = TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? "Dashboard";
  return (
    <span className="min-w-0 truncate text-sm font-medium" title={title}>
      {title}
    </span>
  );
}
