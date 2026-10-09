"use client";

import { useId } from "react";
import { Area, AreaChart, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/** 28px trend line flush to the bottom of a KPI cell. Decorative: the cell carries an sr-only list of the same values. */
export function Sparkline({ values }: { values: (number | null)[] }) {
  const gid = useId().replace(/\W/g, "");
  const reduced = useReducedMotion();
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div aria-hidden className="h-7 w-full">
      {values.some((v) => v !== null) && (
        <ChartContainer config={{ v: { color: "var(--chart-1)" } }} className="aspect-auto h-7 w-full" initialDimension={{ width: 160, height: 28 }}>
          <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <YAxis hide domain={([lo, hi]: readonly [number, number]) => [lo - (hi - lo) * 0.25, hi]} />
            <Area
              dataKey="v"
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={1.5}
              strokeLinejoin="round"
              fill={`url(#${gid})`}
              dot={false}
              activeDot={false}
              isAnimationActive={!reduced}
              animationDuration={500}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}
