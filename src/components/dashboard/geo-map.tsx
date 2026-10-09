"use client";

import { geoEqualEarth, geoPath } from "d3-geo";
import Link from "next/link";
import { useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import { figureMoney, fmtChange, formatMoney } from "@/lib/format";
import type { DashboardData } from "@/server/services/dashboard";

type Country = DashboardData["countries"][number];

// Computed once per module load (the 110m atlas is ~100KB), never per render. Antarctica (010) is dropped.
const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
const land = feature(topo, topo.objects.countries).features.filter((f) => f.id !== "010");
const collection = { type: "FeatureCollection" as const, features: land };
const path = geoPath(geoEqualEarth().fitSize([960, 500], collection)).digits(1);
const [[x0, y0], [x1, y1]] = path.bounds(collection);
const VB = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
const SHAPES = land.map((f, i) => {
  const [cx, cy] = path.centroid(f);
  // a few atlas shapes (Kosovo, N. Cyprus, Somaliland) have no id: key them by index, never String(undefined)
  const yb = path.bounds(f)[1][1]; // bottom edge: the below-anchored tooltip clears the shape
  return { id: f.id === undefined ? `shape-${i}` : String(f.id), d: path(f) ?? "", x: ((cx - VB.x) / VB.w) * 100, y: ((cy - VB.y) / VB.h) * 100, yb: ((yb - VB.y) / VB.h) * 100 };
});
const SHAPE_BY_ID = new Map(SHAPES.map((s) => [s.id, s]));

const FILL = ["", "fill-seq-1", "fill-seq-2", "fill-seq-3", "fill-seq-4", "fill-seq-5"] as const;
const LEVELS = [1, 2, 3, 4, 5] as const;

/** Quintile bucket (1 lowest .. 5 highest) by rank among the countries with revenue; `countries` arrive ranked by revenue. */
const levelOf = (rank: number, n: number) => 5 - Math.floor((rank * 5) / n);

const summary = (c: Country) => `${c.name}: ${formatMoney(c.revenueCents)}, ${c.changePct === null ? "no earlier comparison" : `${fmtChange(c.changePct)} vs previous period`}`;

export function GeoMap({ countries, periodLabel }: { countries: Country[]; periodLabel: string }) {
  const [active, setActive] = useState<string | null>(null);
  const n = countries.length;
  const drawn = countries.flatMap((c, rank) => {
    const shape = c.numeric ? SHAPE_BY_ID.get(c.numeric) : undefined;
    return shape ? [{ c, shape, level: levelOf(rank, n) }] : [];
  });
  const drawnIds = new Set(drawn.map((d) => d.shape.id));
  const undrawn = countries.filter((c) => !c.numeric || !SHAPE_BY_ID.has(c.numeric));
  const hover = drawn.find((d) => d.c.code === active);
  // legend: the lowest revenue in each bucket, so the swatch reads "this colour and up"
  const floors = LEVELS.map((lv) => {
    const vals = drawn.filter((d) => d.level === lv).map((d) => d.c.revenueCents);
    return vals.length ? Math.min(...vals) : null;
  });

  return (
    <figure aria-labelledby="geo-map-title" className="surface flex h-full flex-col p-4 md:p-5">
      <h2 id="geo-map-title" className="text-sm font-semibold">
        Revenue by country
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{periodLabel}</p>
      <figcaption className="sr-only">
        World map shaded by revenue, darker meaning more. Each country with revenue is a link to its breakdown. The country ranking beside it lists every country.
      </figcaption>

      <div className="my-auto">
      <div className="relative py-4">
        <svg
          viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
          role="group"
          aria-label="World map of revenue by country"
          className="block h-auto w-full"
        >
          <g aria-hidden className="fill-seq-empty stroke-card" strokeWidth={0.5}>
            {SHAPES.filter((s) => !drawnIds.has(s.id)).map((s) => (
              <path key={s.id} d={s.d} />
            ))}
          </g>
          {drawn.map(({ c, shape, level }) => (
            <Link
              key={c.code}
              href={c.href}
              tabIndex={0}
              aria-label={summary(c)}
              className={`${FILL[level]} cursor-pointer stroke-card stroke-[0.5] outline-none transition-opacity duration-(--dur-fast) hover:stroke-foreground hover:stroke-[1.5] focus-visible:stroke-foreground focus-visible:stroke-[1.5]`}
              onMouseEnter={() => setActive(c.code)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(c.code)}
              onBlur={() => setActive(null)}
            >
              <path d={shape.d} />
            </Link>
          ))}
          {/* painted last so neighbours never cover the active outline; non-scaling so it stays 2px on a 360px map */}
          {hover && (
            <path
              aria-hidden
              d={hover.shape.d}
              className="pointer-events-none fill-none stroke-foreground [vector-effect:non-scaling-stroke]"
              strokeWidth={2}
            />
          )}
        </svg>

        {hover && (
          <div
            aria-hidden
            style={{ left: `${Math.min(88, Math.max(12, hover.shape.x))}%`, top: `${hover.shape.y < 30 ? hover.shape.yb : hover.shape.y}%` }}
            className={`pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-pop ${hover.shape.y < 30 ? "mt-2" : "-translate-y-[calc(100%+0.5rem)]"}`}
          >
            <p className="text-xs font-medium text-muted-foreground">{hover.c.name}</p>
            <p data-numeric className="mt-1 text-body-sm font-medium">
              {formatMoney(hover.c.revenueCents)}
            </p>
            <p data-numeric className="text-xs text-muted-foreground">
              {hover.c.changePct === null ? "No earlier comparison" : `${fmtChange(hover.c.changePct)} vs previous period`}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-x-4 gap-y-2" aria-hidden>
        <p className="w-full text-xs font-medium text-muted-foreground">Revenue per country, lowest to highest</p>
        <ul className="flex gap-1">
          {LEVELS.map((lv, i) => (
            <li key={lv} className="flex w-12 flex-col gap-1">
              <span className={`h-2 rounded-sm ${["bg-seq-1", "bg-seq-2", "bg-seq-3", "bg-seq-4", "bg-seq-5"][i]}`} />
              <span data-numeric className="text-xs text-chart-axis">
                {floors[i] === null ? "" : figureMoney(floors[i])}
              </span>
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-1.5 text-xs text-chart-axis">
          <span className="h-2 w-4 rounded-sm bg-seq-empty ring-1 ring-border" />
          No revenue
        </p>
      </div>
      </div>
      {undrawn.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Too small to draw on this map, but counted in the ranking: {undrawn.map((c) => c.name).join(", ")}.
        </p>
      )}
    </figure>
  );
}
