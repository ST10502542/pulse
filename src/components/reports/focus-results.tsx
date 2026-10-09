"use client";

import { useEffect, useRef } from "react";

/** After a drill navigation the clicked row is gone and focus falls to <body>: put it on the results heading. Leaves focus alone when it is still on a control (selects, sort headers). `query` is the page's own report URL, so a change means a navigation (no useSearchParams: it made pre-hydration clicks flaky). */
export function FocusResults({ query }: { query: string }) {
  const seen = useRef(query); // compared by value, so StrictMode's double mount-effect does not count as a navigation
  useEffect(() => {
    if (seen.current === query) return;
    seen.current = query;
    const a = document.activeElement;
    if (a && a !== document.body) return;
    (document.getElementById("breakdown-title") ?? document.getElementById("customers-title"))?.focus();
  }, [query]);
  return null;
}
