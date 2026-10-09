import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtChange, fmtPts } from "@/lib/format";

/**
 * Change vs the previous period. Colour follows the judgement (goodWhenUp x sign), never the sign alone,
 * and every pill also carries an arrow and an explicit sign.
 */
export function DeltaPill({
  change,
  kind,
  goodWhenUp,
}: {
  change: number | null;
  kind: "money" | "count" | "rate";
  goodWhenUp: boolean;
}) {
  const text = kind === "rate" ? fmtPts(change) : fmtChange(change);
  const dir = text.startsWith("+") ? 1 : text.startsWith("-") ? -1 : 0; // sign of the ROUNDED value
  const good = dir === 0 ? null : (dir > 0) === goodWhenUp;
  const Icon = dir > 0 ? ArrowUpRightIcon : dir < 0 ? ArrowDownRightIcon : MinusIcon;
  return (
    <span
      data-numeric
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-body-sm leading-none font-medium",
        good === null && "bg-muted text-muted-foreground",
        good === true && "bg-positive-soft text-positive",
        good === false && "bg-negative-soft text-negative",
      )}
    >
      <Icon className="size-3" strokeWidth={1.75} aria-hidden />
      {text}
    </span>
  );
}
