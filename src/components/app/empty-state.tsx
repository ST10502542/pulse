import type { ReactNode } from "react";

/** Left-aligned panel inside the content column. No illustration, no icon (DESIGN.md, States). */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className="surface max-w-2xl p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-5 flex flex-wrap items-center gap-3">{action}</div>}
    </section>
  );
}
