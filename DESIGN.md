---
version: alpha
name: Pulse - Tidewater Ledger
description: Executive analytics that reads like a well-kept ledger. Ink-slate neutrals, one deep-teal accent that carries action, focus and the primary data series, an ink navigation rail in both themes, and condensed tabular figures as the typographic signature. Dense but calm; every number is traceable and every colour is validated for contrast and colour-vision deficiency in light and dark.
colors:
  primary: "#006966"
  on-primary: "#FFFFFF"
  background: "#F6F8FA"
  foreground: "#111821"
  surface: "#FFFFFF"
  on-surface: "#111821"
  secondary: "#EDF0F4"
  on-secondary: "#111821"
  muted: "#EDF0F4"
  muted-foreground: "#58616D"
  accent: "#E0F5F4"
  on-accent: "#024745"
  border: "#DEE2E7"
  input: "#858D95"
  ring: "#028380"
  error: "#BE2323"
  positive: "#15733C"
  positive-soft: "#E0F7E5"
  negative: "#BE2323"
  negative-soft: "#FEEDEB"
  warning: "#915C08"
  warning-soft: "#FFF2D9"
  chart-1: "#018D87"
  chart-2: "#3368D0"
  chart-3: "#E4762C"
  chart-4: "#CD4290"
  chart-5: "#E1A01D"
  chart-6: "#6C3FAF"
  chart-7: "#7BAA2B"
  chart-8: "#45AADE"
  chart-grid: "#E5E8EC"
  chart-axis: "#6E757F"
  seq-empty: "#EDF0F4"
  seq-1: "#68BFBC"
  seq-2: "#27A6A3"
  seq-3: "#008986"
  seq-4: "#026A68"
  seq-5: "#014D4B"
  rail: "#0D131B"
  on-rail: "#D3D8DE"
  rail-muted: "#979FAA"
  rail-accent: "#1F2834"
  on-rail-accent: "#FFFFFF"
  rail-primary: "#55D6C7"
  on-rail-primary: "#001B1C"
  rail-border: "#1F2731"
  dark-background: "#090D13"
  dark-foreground: "#EDF0F4"
  dark-surface: "#0F151B"
  dark-popover: "#161C24"
  dark-primary: "#55D6C7"
  dark-on-primary: "#001B1C"
  dark-muted: "#191F26"
  dark-muted-foreground: "#9CA6B1"
  dark-accent: "#082D2B"
  dark-on-accent: "#A3E7DD"
  dark-border: "#242931"
  dark-input: "#5F666F"
  dark-ring: "#2FC3B6"
  dark-error: "#F66C69"
  dark-positive: "#61DA92"
  dark-positive-soft: "#0F2E1B"
  dark-negative: "#FC7A75"
  dark-negative-soft: "#401D1B"
  dark-warning: "#F5C25F"
  dark-warning-soft: "#38280A"
  dark-chart-1: "#1BA79F"
  dark-chart-2: "#4E82E5"
  dark-chart-3: "#DE6E29"
  dark-chart-4: "#D44996"
  dark-chart-5: "#BE8403"
  dark-chart-6: "#8D67D2"
  dark-chart-7: "#6D9D2D"
  dark-chart-8: "#369DD1"
  dark-chart-grid: "#1D2228"
  dark-chart-axis: "#848D98"
  dark-seq-empty: "#191F26"
  dark-seq-1: "#0C625D"
  dark-seq-2: "#04837C"
  dark-seq-3: "#14A49C"
  dark-seq-4: "#3DC5BB"
  dark-seq-5: "#7CE6DD"
typography:
  page-title:
    fontFamily: Instrument Sans
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.015em
  section-title:
    fontFamily: Instrument Sans
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: -0.01em
  card-title:
    fontFamily: Instrument Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.4
  figure-xl:
    fontFamily: Instrument Sans
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: -0.02em
    fontFeature: '"tnum"'
    fontVariation: '"wdth" 88'
  figure-lg:
    fontFamily: Instrument Sans
    fontSize: 30px
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: -0.02em
    fontFeature: '"tnum"'
    fontVariation: '"wdth" 88'
  answer:
    fontFamily: Instrument Sans
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: Instrument Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: Instrument Sans
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  numeric:
    fontFamily: Instrument Sans
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.45
    fontFeature: '"tnum"'
  label:
    fontFamily: Instrument Sans
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: 0.005em
  axis:
    fontFamily: Instrument Sans
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.2
    fontFeature: '"tnum"'
  mono:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: 4px
  md: 6px
  lg: 8px
  xl: 10px
  2xl: 14px
  full: 9999px
spacing:
  base: 4px
  "0.5": 2px
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "10": 40px
  "12": 48px
  card-padding: 20px
  card-padding-mobile: 16px
  grid-gap: 16px
  section-gap: 32px
  page-gutter: 32px
  page-gutter-mobile: 16px
  content-max: 1440px
  rail-width: 232px
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.xl}"
    padding: 20px
  card-meta:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    height: 36px
    padding: 14px
    typography: "{typography.card-title}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.lg}"
    height: 36px
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: 36px
  focus-ring:
    backgroundColor: "{colors.ring}"
    size: 2px
  segmented-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
  segmented-track:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.lg}"
    height: 32px
  kpi-strip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    typography: "{typography.figure-lg}"
  delta-up-good:
    backgroundColor: "{colors.positive-soft}"
    textColor: "{colors.positive}"
    rounded: "{rounded.sm}"
    typography: "{typography.numeric}"
  delta-down-bad:
    backgroundColor: "{colors.negative-soft}"
    textColor: "{colors.negative}"
    rounded: "{rounded.sm}"
    typography: "{typography.numeric}"
  delta-neutral:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.sm}"
  banner-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    rounded: "{rounded.lg}"
  badge-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
  rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.on-rail}"
    width: 232px
  rail-item-muted:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.rail-muted}"
  rail-item-active:
    backgroundColor: "{colors.rail-accent}"
    textColor: "{colors.on-rail-accent}"
    rounded: "{rounded.md}"
  rail-divider:
    backgroundColor: "{colors.rail-border}"
    size: 1px
  rail-brand-mark:
    backgroundColor: "{colors.rail-primary}"
    textColor: "{colors.on-rail-primary}"
    rounded: "{rounded.md}"
  table-header:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
  table-row-hover:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
  table-divider:
    backgroundColor: "{colors.border}"
    size: 1px
  input-edge:
    backgroundColor: "{colors.input}"
    size: 1px
  error-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.error}"
  chart-series-1:
    backgroundColor: "{colors.chart-1}"
  chart-series-2:
    backgroundColor: "{colors.chart-2}"
  chart-series-3:
    backgroundColor: "{colors.chart-3}"
  chart-series-4:
    backgroundColor: "{colors.chart-4}"
  chart-series-5:
    backgroundColor: "{colors.chart-5}"
  chart-series-6:
    backgroundColor: "{colors.chart-6}"
  chart-series-7:
    backgroundColor: "{colors.chart-7}"
  chart-series-8:
    backgroundColor: "{colors.chart-8}"
  chart-gridline:
    backgroundColor: "{colors.chart-grid}"
    size: 1px
  chart-axis-label:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.chart-axis}"
    typography: "{typography.axis}"
  map-no-data:
    backgroundColor: "{colors.seq-empty}"
  map-quintile-1:
    backgroundColor: "{colors.seq-1}"
  map-quintile-2:
    backgroundColor: "{colors.seq-2}"
  map-quintile-3:
    backgroundColor: "{colors.seq-3}"
  map-quintile-4:
    backgroundColor: "{colors.seq-4}"
  map-quintile-5:
    backgroundColor: "{colors.seq-5}"
  ask-answer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.answer}"
  id-chip:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
  dark-page:
    backgroundColor: "{colors.dark-background}"
    textColor: "{colors.dark-foreground}"
  dark-card:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-foreground}"
  dark-card-meta:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-muted-foreground}"
  dark-popover:
    backgroundColor: "{colors.dark-popover}"
    textColor: "{colors.dark-foreground}"
  dark-button-primary:
    backgroundColor: "{colors.dark-primary}"
    textColor: "{colors.dark-on-primary}"
  dark-badge-accent:
    backgroundColor: "{colors.dark-accent}"
    textColor: "{colors.dark-on-accent}"
  dark-delta-up-good:
    backgroundColor: "{colors.dark-positive-soft}"
    textColor: "{colors.dark-positive}"
  dark-delta-down-bad:
    backgroundColor: "{colors.dark-negative-soft}"
    textColor: "{colors.dark-negative}"
  dark-delta-neutral:
    backgroundColor: "{colors.dark-muted}"
    textColor: "{colors.dark-muted-foreground}"
  dark-banner-warning:
    backgroundColor: "{colors.dark-warning-soft}"
    textColor: "{colors.dark-warning}"
  dark-error-text:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-error}"
  dark-divider:
    backgroundColor: "{colors.dark-border}"
    size: 1px
  dark-input-edge:
    backgroundColor: "{colors.dark-input}"
    size: 1px
  dark-focus-ring:
    backgroundColor: "{colors.dark-ring}"
    size: 2px
  dark-chart-series-1:
    backgroundColor: "{colors.dark-chart-1}"
  dark-chart-series-2:
    backgroundColor: "{colors.dark-chart-2}"
  dark-chart-series-3:
    backgroundColor: "{colors.dark-chart-3}"
  dark-chart-series-4:
    backgroundColor: "{colors.dark-chart-4}"
  dark-chart-series-5:
    backgroundColor: "{colors.dark-chart-5}"
  dark-chart-series-6:
    backgroundColor: "{colors.dark-chart-6}"
  dark-chart-series-7:
    backgroundColor: "{colors.dark-chart-7}"
  dark-chart-series-8:
    backgroundColor: "{colors.dark-chart-8}"
  dark-chart-gridline:
    backgroundColor: "{colors.dark-chart-grid}"
    size: 1px
  dark-chart-axis-label:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-chart-axis}"
  dark-map-no-data:
    backgroundColor: "{colors.dark-seq-empty}"
  dark-map-quintile-1:
    backgroundColor: "{colors.dark-seq-1}"
  dark-map-quintile-2:
    backgroundColor: "{colors.dark-seq-2}"
  dark-map-quintile-3:
    backgroundColor: "{colors.dark-seq-3}"
  dark-map-quintile-4:
    backgroundColor: "{colors.dark-seq-4}"
  dark-map-quintile-5:
    backgroundColor: "{colors.dark-seq-5}"
---

# Pulse Design System: Tidewater Ledger

## Overview

Pulse is the morning read for a SaaS founder, CFO or Head of Sales: open it, see what moved, ask why, trust the answer. The interface should feel like a **well-kept ledger in a quiet room**: precise, dense, unhurried. It borrows Stripe's restraint with numbers (hairlines, tabular figures, one accent) and Power BI's working-tool structure (a dark navigation rail, a canvas of report tiles), and keeps neither brand's identity.

Personality: **exact, calm, accountable.** Nothing decorates. Every pixel either shows a number, explains a number, or lets you act on a number.

Mode: **Operate.** Scanability, consistency and traceability outrank expression. The brand lives in four precise details, which every screen must carry:

1. **Condensed tabular figures.** Big numbers use Instrument Sans at width 88 with tabular numerals (`figure` utility). They read like a printed financial statement and never jitter when values change.
2. **The ledger strip.** The five KPIs sit in one joined surface divided by hairline rules, like columns of a ledger. They are not five floating cards.
3. **The ink rail.** The left navigation is ink (`rail`) in both themes, so the light theme has a strong anchor and the dark theme feels continuous.
4. **One teal thread.** Deep teal is the only accent. It marks the primary action, the focus ring, the active nav item, the primary data series (actual revenue) and the map's magnitude ramp. When something is teal, it is either "you can act here" or "this is the main number".

Audience context: executives on a 13 to 16 inch laptop in the morning, sometimes a phone between meetings. Desktop at 1280px or wider is primary. 360px must remain fully usable.

## Colors

One palette, two selected themes (light and dark are each designed, not auto-inverted). Neutrals are ink-slate with a faint cool tint (hue ~250) so the teal accent sits naturally. Hex values here are normative and identical to `src/app/globals.css`.

- **Ledger Teal (`primary` #006966 / dark #55D6C7):** primary buttons, links, active segmented control indicator, focus ring (`ring`), selected row marker. In dark mode the teal brightens and its text flips to near-black (`dark-on-primary`).
- **Ink (`foreground` #111821):** all primary text and figures. Never pure black.
- **Slate (`muted-foreground` #58616D):** labels, captions, axis titles, metadata. 5.9:1 on the page, 6.3:1 on cards.
- **Porcelain (`background` #F6F8FA) and White (`surface`):** page and cards. Cards are white on porcelain, separated by a hairline (`border` #DEE2E7) and a near-invisible shadow.
- **Midnight (`dark-background` #090D13, `dark-surface` #0F151B, `dark-popover` #161C24):** the dark theme's three-step surface ladder. Depth comes from the step, not from shadow.
- **Rail Ink (`rail` #0D131B):** the navigation rail in both themes.
- **Positive / Negative (`positive` #15733C, `negative` #BE2323, each with a `-soft` fill):** reserved for delta direction judged good or bad. Never used for a data series.
- **Warning (`warning` #915C08 on `warning-soft`):** the stale-data banner and import warnings only.

**Delta colour logic.** Colour follows the judgement, not the sign: `goodWhenUp x sign`. Revenue +8% is positive; churn +1.7 pts is negative. Every delta also shows an arrow icon (ArrowUpRight / ArrowDownRight / Minus from lucide) and an explicit sign, so colour is never the only carrier of meaning. `n/a` uses `delta-neutral`.

**Chart palette (categorical, fixed order).** `chart-1` to `chart-8` are teal, blue, orange, magenta, amber, violet, lime and sky. The order is the colour-vision safety mechanism: it was chosen by enumerating orderings through the dataviz validator. Worst adjacent CVD separation is dE 16.6 in light and 15.3 in dark (target 8), the normal-vision floor is 17.5 / 17.1 (minimum 15), and slots 1 to 3 pass the all-pairs test in both themes. Rules:
- Assign slots in order and never cycle. A 9th series folds into "Other" (`muted-foreground` fill).
- Colour follows the entity, never its rank. A segment keeps its colour across every chart and filter: **SMB = chart-1, Mid-Market = chart-2, Enterprise = chart-3**. Products and countries get slots by a stable order (alphabetical within the dataset), not by revenue rank.
- Nominal bars that are one series (top products, countries) all use `chart-1`. Length shows the value. Never colour bars by value.
- In light mode `chart-5`, `chart-7` and `chart-8` are below 3:1 on white. Any chart using them must ship direct labels or a visible legend plus the table view.
- Text never wears a series colour. Values and legend labels use ink or slate; a 8px swatch beside them carries identity.

**Sequential ramp (choropleth).** `seq-1` to `seq-5` are one teal hue in quintile buckets. Light runs pale to deep; dark flips so low values recede into the surface and high values glow. Countries without data use `seq-empty` (the muted fill). The lightest bucket clears 2:1 against the surface in both themes, so no bucket disappears. The spec's `color-mix(... var(--chart-1) N% ...)` approach is replaced by these tokens (`fill-seq-1` ... `fill-seq-5`).

**Chart chrome.** Gridlines use `chart-grid` (horizontal only, hairline, no vertical grid). Axis tick labels use `chart-axis` (4.65:1 light, 5.46:1 dark). No axis lines except the baseline.

Contrast is verified: all text pairs reach 4.5:1 or more and focus rings and input edges 3:1 or more, in both themes (full table in `.pipeline/design.md`).

## Typography

Two families, both free on Google Fonts and loaded with `next/font/google`:

- **Instrument Sans** (variable: `wght` 400-700, `wdth` 75-100) for everything. It has true tabular figures (`tnum`), a calm grotesk texture at 13-14px, and a width axis that gives figures a condensed, financial-statement cut without a second family. Load with `axes: ["wdth"]` and variable `--font-instrument-sans`.
- **JetBrains Mono** only for machine strings: customer IDs, CSV column names, ISO codes, the keyboard hint (`Ctrl K`). Variable `--font-jetbrains-mono`.

Not Inter, and not Geist (the sibling products use Geist; Pulse must not look like them).

Scale (px): 12 / 13 / 14 / 16 / 17 / 24 / 30 / 44. No other sizes.

- `page-title` 24/600: one per page, left-aligned, sentence case.
- `section-title` 16/600: section headings inside a page (Revenue, Top products, Geography).
- `card-title` 14/600: tile titles. Use a plain noun ("Revenue trend"), not an uppercase eyebrow.
- `figure-lg` 30/600 width 88: KPI values in the ledger strip. `figure-xl` 44/600: the weekly report headline number and the drill-down headline.
- `answer` 17/400 line-height 1.6: Ask Pulse answers and the report's "Month in review". Inline numbers inside it use the `num` utility (tabular, 600).
- `body` 14/400, `body-sm` 13/400, `numeric` 13/500 tabular for table cells and delta pills, `label` 12/500 for column headers and meta, `axis` 12/400 tabular for chart ticks.

Rules: numbers in tables, axes, tooltips, deltas and KPIs are tabular (base CSS already applies `tabular-nums` to `table`, `time`, `[data-numeric]` and Recharts ticks). Right-align numeric columns. Headings are always roman, never italic. Max line length for prose is 68ch. No uppercase wide-tracked eyebrows; at most one uppercase micro-label per screen, and only for a real category such as `FORECAST`.

## Layout

A 4px spacing grid; use Tailwind's default spacing steps only (1, 2, 3, 4, 5, 6, 8, 10, 12). No arbitrary `p-[13px]` values.

**App shell.** Ink rail (232px, collapsible to 56px icons) on the left; a 56px top bar holding the page breadcrumb, the Ask Pulse command pill (`Ask Pulse   Ctrl K`) and the user menu; content in a max 1440px column with 32px gutters (16px under 768px). Below 1024px the rail becomes a sheet behind a menu button.

**Dashboard.** Composition, top to bottom:
1. Page header: workspace name as `page-title` on the left, period segmented control (Last month, Last 3 months, Last 12 months) on the right; the comparison label ("vs Aug 2026") in `label` below the title.
2. Stale-data banner if needed (`banner-warning`, full width).
3. **Ledger strip:** one `kpi-strip` surface, five equal cells divided by 1px `border` rules. Each cell: label (12/500 slate), value (`figure-lg`), delta pill, a 28px-tall sparkline flush to the bottom. At 768-1279px it becomes a 3 + 2 grid; below 640px a 2-column grid with the fifth cell spanning both columns. Hairlines persist between cells at every width.
4. A 12-column grid from 1280px up: revenue trend + forecast spans 7, top products spans 5, and both tiles share one height (the chart flexes to fill, never below 280px). Below 1280px the two stack in one column, because a 4-column products table cannot hold name, money and change beside a 232px rail.
5. Geography: map spans 7, ranked country list spans 5, from 1280px (`xl`) up, the same breakpoint as row 4 and for the same reason (at 1024px the rail leaves about 730px, too narrow for a legible map beside a 4-column list). Below 1280px the list comes first and the map follows, full width. Keep DOM order equal to visual order at every width (list first in the DOM; at `xl` place the list in the right column with `xl:col-start-8 xl:row-start-1` and the map with `xl:col-span-7 xl:col-start-1 xl:row-start-1`), so Tab order never contradicts what the eye reads.

**Drill-down (/reports).** Controls in a single row above the content (metric, dimension, period), filter chips directly below, a headline row with `figure-xl` (`figure text-3xl md:text-figure-xl`: 30px below 768px so a seven-figure amount with cents fits at 360px, 44px from 768px up), then the breakdown table. The delta pill and the comparison line sit directly beside the headline figure, never pushed to the far edge of the tile. Tables scroll inside `overflow-x-auto` and never push the page sideways. At 360px a table may scroll horizontally only for secondary columns: the label, the value the headline adds up to and the Change pill must be visible without scrolling. Move secondary facts into a muted second line under the label, and use compact money (`figureMoney`, full value in `title`) below 640px. Compact money has one rule everywhere: from $1,000 up it is 3 significant digits with a unit ($9.40K, $812K, $2.04M); below $1,000 it is the exact amount with cents ($80.00, $350.50), never a one-decimal form like "$80.0" or a rounded "$351" that disagrees with a table cell showing $350.50.

**Weekly report.** A document, not a dashboard: a board memo you could forward as a PDF. Single 760px column (`max-w-190`); the toolbar (back link, Print) sits inside the same column, never at the far edge of `main`. Order: (1) header: eyebrow "Weekly report · {workspace name}", H1 week range, one muted line with the comparison week and generated time; (2) "This week": revenue headline in `figure text-3xl md:text-figure-xl` with the delta pill beside it and the previous week underneath in the same money form as the headline, then the ledger strips: flows (New, Churned, Trials; 3 columns from 640px, also 3 columns at 360px when each cell fits, otherwise 1) and stocks (MRR, Customers at week end; 2 columns). Flows and stocks stay in separate strips (a 3 + 2 split, not one 3 x 2 grid), because one is a change over the week and the other a position at its end; (3) "Month in review" in `answer` type (context, so it follows the week, never leads it); (4) Forecast, Top products, Geography tables. Forecast values are estimates: show them in compact money (`figureMoney`), never to the cent. Dates in prose use `formatDate`, never ISO strings. A zero-event week keeps the section and says so in `answer` type instead of showing zeros.

**Print.** The print stylesheet in the tokens file (`@media print` in globals.css) is the print token set: it forces the light palette in both themes (white page, black text, `--muted-foreground` darkened to #3d444d for paper, `--border` #c9ced5), drops card elevation, sets 11pt body and a 16mm `@page` margin. It also forces `html` to `color-scheme: light` and a white background with `!important`, because next-themes writes `color-scheme: dark` inline on `html` and Chrome would otherwise paint the page margins dark when background graphics are on. Its hex values are tokens, so they live there and only there; components never reference print colours directly. App chrome (rail, top bar, toolbar) is `print:hidden`; sections, tables and strips are `break-inside: avoid`. The printed page must still say whose report it is (workspace name in the header) since the URL and rail are gone. Target: the demo report fits on 2 A4 or Letter pages with nothing cut.

Gaps: 16px between tiles, 32px between sections, card padding 20px (16px on mobile). Never centre a dashboard layout; everything is left-aligned to the content edge.

## Elevation & Depth

Depth is mostly **tonal and hairline**, not shadow.

- **Level 0, page:** `background`.
- **Level 1, tile:** `surface` + 1px `border` + `shadow-card` (light: `0 1px 2px rgb(16 24 34 / .04), 0 1px 1px rgb(16 24 34 / .03)`; dark: a 3% white inset top highlight only). This is the only shadow on resting content.
- **Level 2, overlays** (popover, tooltip, dropdown, Ask Pulse dialog): `popover` + `shadow-pop` (light: `0 10px 28px -8px rgb(16 24 34 / .18)`; dark: a deep black shadow plus a 4% white ring). Dialog backdrop is `bg-foreground/30` in light and `bg-black/60` in dark, with no blur.

No glassmorphism, no glows, no gradients on surfaces. The only gradient in the product is the revenue area fill (chart-1 from 22% to 0% opacity, top to bottom).

### Motion

Motion explains change; it never decorates. One easing family: `ease-out-quart` (cubic-bezier(.25,1,.5,1)) for entrances and state changes. Durations: `--dur-fast` 120ms (hover, press, pill colour), `--dur-base` 180ms (popover, dropdown), `--dur-slow` 320ms (dialog, sheet), `--dur-count` 600ms (KPI number count-up, which runs once on first paint and on period change, never on hover).
- The period segmented control swaps the thumb background at `--dur-fast`; it does not slide (each option is a link and the page re-renders).
- Charts animate once on mount (Recharts `animationDuration={500}`, `animationEasing="ease-out"`) and not on tooltip interaction.
- No looping animation anywhere except the pending spinner.
- `prefers-reduced-motion: reduce` sets all durations to 0 (already in globals.css). Components must also pass `isAnimationActive={false}` to Recharts and skip the count-up (render the final value) when `useReducedMotion`/`matchMedia` says so.

## Shapes

Tight and instrument-like. Corners are small so dense grids stay crisp.

- `sm` 4px: delta pills, badges, ID chips, filter chips.
- `md` 6px: segmented control thumb, rail items, menu items.
- `lg` 8px: buttons, inputs, selects, banners (shadcn `rounded-lg`).
- `xl` 10px: cards, the ledger strip, tables in surfaces (shadcn `rounded-xl`).
- `2xl` 14px: dialogs and sheets.
- `full`: avatars and the period indicator dot only. No pill-shaped buttons.

Chart marks: bar data-ends rounded 4px on the value end only, anchored square on the baseline; 2px surface gap between adjacent bars and stacked segments. Lines are 2px (sparklines 1.5px) with round joins; active dots are 8px with a 2px `surface` ring.

## Components

All components are shadcn base-nova on @base-ui, restyled through tokens only. Use `render={<Link/>}`, not `asChild`.

**Buttons.** Primary = `bg-primary text-primary-foreground`, 36px tall, `rounded-lg`, label 14/600. Exactly one primary per view (Load demo data, Replace data, Generate now, Ask). Secondary = `secondary`; ghost for toolbar icons. Destructive actions sit behind `ConfirmDialog`. Pressed state: `translate-y-px`. Loading state: spinner + verb in progress ("Importing...") and `disabled`.

**Focus (non-negotiable).** Every interactive element shows a 2px `ring` at full strength: replace base-nova's `focus-visible:ring-ring/50` with `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` (50% alpha fails 3:1). Links, table rows and map shapes get the base outline from globals.css. Map countries show focus as a `foreground` stroke at 1.5px, applied with `focus-visible:` utilities on the shape itself (a base-layer rule loses to the shape's own `stroke-card stroke-[0.5]` utilities). After a drill navigation, focus moves to the new view's table heading, and every app page starts with a "Skip to content" link.

**Period segmented control.** `segmented-track` (muted, 32px) holding three links; the active one is a raised `surface` thumb with `shadow-card` and `aria-current="page"`. Keyboard: Tab to the group, each item is a link.

**Ledger strip / KPI cell.** Each cell is a full `Link` (focus ring wraps the cell). Hover: `bg-muted/50` at 120ms. Contents: label, `figure-lg` value, `DeltaPill`, sparkline (`aria-hidden`, with an sr-only list of the 12 values). Rate KPIs show "3.1% → 4.8%" in `body-sm` slate (the arrow is `aria-hidden`, with an sr-only "to") under the value, and the pill shows "+1.7 pts".

**DeltaPill.** `rounded-sm`, 20px tall, 6px horizontal padding, `numeric` type, an arrow icon at 12px + signed text ("+8.4%", "-17%", "+1.7 pts"). Variants: `delta-up-good`, `delta-down-bad`, and the same two when the direction is the bad one (churn up = `delta-down-bad` colours with an up arrow). `n/a` = `delta-neutral` with a Minus icon.

**Revenue chart.** `ComposedChart`, at least 280px tall on desktop (it flexes to match the products tile) and 220px on mobile. X ticks use `interval="equidistantPreserveStart"` so skipped months are always evenly spaced. The selected period is shaded on the chart (`ReferenceArea`, `muted` fill) so the period control and the chart visibly agree. Actual: `chart-1` 2px line + gradient area. Forecast: `chart-1` 2px dashed line (`strokeDasharray="4 4"`) + range band at 12% opacity, with a vertical `chart-axis` dashed rule at the last actual month labelled "Forecast" in `label` type. Y axis compact money (`$1.2M`), at most 5 ticks, no axis line; X axis month abbreviations. Crosshair tooltip on hover and keyboard focus: `popover`, `shadow-pop`, month in `label`, values in `numeric` with full money formatting. Clickable points get `cursor-pointer` and a larger 16px invisible hit target.

**Top products and country list.** Ranked tables: name (left), revenue (right, tabular), share as a thin inline bar (`chart-1`, 4px tall, no background track, length relative to the largest named row, so it shows rank) + the exact percent beside it, change as a DeltaPill. Rows are links with `table-row-hover`. "Other" is plain text in slate.

**Geo map.** Equal Earth projection on `surface`; countries with data are filled `seq-1`..`seq-5` by quintile with a 0.5px `surface` stroke between shapes; no-data countries are `seq-empty`. A compact legend (5 swatches with the quintile money ranges in `axis` type) sits under the map. Tooltip as the chart tooltip. The ranked list is always shown alongside; the map is never the only way to read the data.

**Ask Pulse.** Trigger: a 36px command pill in the top bar (`input` edge, slate text "Ask Pulse", a mono `Ctrl K` / `Cmd K` key chip on the right). Dialog: `2xl` radius, 760px wide (the same measure as the weekly report column, so the 6-column numbers table fits without clipping; never wider than the viewport minus 16px gutters each side), input at the top in `answer` type (Tailwind `text-answer`, defined in globals.css as `--text-answer: 17px` with line-height 1.6), suggestion chips below when empty. The answer is the hero: `answer` type, numbers inline with the `num` utility, the intent label as `badge-accent`, then a `<details>` "Show the numbers" table. The pending state is a 3-line skeleton in answer type, not a chat bubble. No avatars, no sparkle icons, no typing animation, and no "AI" gradient.

**Tables.** Header row `label` type, slate, bottom border; rows 40px (36px compact; 48px when a share bar sits under the label), 1px `border` dividers; numeric columns right-aligned and tabular; sort headers show an arrow and set `aria-sort`. Pagination links at the bottom right ("Page 2 of 14").

**Row links (stretched link).** A drillable row is one link: the first cell holds the `<a>` with `after:absolute after:inset-0` and the `<tr>` is `relative`, so the whole row is the click target and the focus ring (`focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring`) outlines the full row. Only one interactive element per row; the link text carries an sr-only suffix naming the next level (", see by product"). A trailing `ChevronRight` (`aria-hidden`) marks drillable rows; non-drillable rows have none. Use this same pattern for every ranked list (top products, country ranking).

**Filter chips.** `rounded-sm`, `secondary` fill, "Segment: Enterprise" with an X icon; the whole chip is the remove link and has an accessible name ("Remove filter Segment: Enterprise").

**Banners.** Stale data: `banner-warning` with an AlertTriangle icon and text "Your data ends on Jun 14, 2026." (dates always come from `formatDate`) plus a link to Import.

**Rail.** `className="dark"` on the `<Sidebar>` root and on the mobile `SheetContent`, so every nested control uses dark tokens in both themes. Brand mark: a 24px `rail-primary` square (`rounded-md`) with a 2px pulse glyph, then "Pulse" in 16/600 (`text-base font-semibold`, on the type scale). Items: 32px tall, lucide icon 16px at 1.75 stroke, `rail-muted` text, active = `rail-accent` background + `on-rail-accent` text + a 2px teal bar on the left edge.

**Icons.** lucide-react only, 16px in UI and 14px in pills, `strokeWidth={1.75}`. No emoji anywhere.

### States (designed, not defaulted)

- **Loading:** skeletons match the final layout exactly (ledger strip cells, chart frame with 4 faint gridlines, 6 table rows) in `muted` with a 1.2s opacity shimmer that is disabled under reduced motion. No full-page spinners.
- **Empty workspace:** left-aligned panel inside the content column (not centred on the page): `section-title` "No data yet", one sentence of `body` ("Load the demo dataset to explore Pulse, or import your own CSV."), the primary **Load demo data** button and a secondary **Import CSV** link. No illustration and no emoji.
- **Filtered empty:** "No rows match these filters." + "Clear filters" link, inside the table frame.
- **Error:** `(app)/error.tsx` shows "Something went wrong loading this page." with **Retry**; inline form errors are `error` text under the field with `aria-describedby`; import row errors are a table (Row, Column, Reason) with "and N more".
- **n/a values:** an en-width slate "n/a" with a tooltip giving the reason ("No trials in this period").
- **Forecast unavailable:** a muted note in the chart footer: "Forecast needs at least 6 complete months of data."
- **Demo workspace:** disabled controls keep their layout and show a one-line slate note explaining why ("Import is disabled in the shared demo.").

### Accessibility

WCAG 2.2 AA: text 4.5:1, large figures and UI edges 3:1 (all verified). Full keyboard path: rail, then top bar (Ask Pulse also opens with Ctrl/Cmd+K), then period control, KPI cells, chart points, table rows and map countries in reading order. Every chart is a `<figure>` with a `<figcaption>` and an sr-only data table; sparklines are `aria-hidden` with an sr-only list. Ask Pulse answers are `aria-live="polite"`. Touch targets are 40px minimum on mobile (KPI cells, rows, chips). Text resizes to 200% without loss of content. `forced-colors: active` keeps outlines and lets chart marks fall back to system colours.

## Do's and Don'ts

**Do**
- Use tokens only: `bg-card`, `text-muted-foreground`, `fill-chart-1`, `fill-seq-3`, `text-positive`. Hex, `rgb()` and `oklch()` literals in components are a review failure.
- Put the number first and the explanation right beside it. Every KPI, row and map shape links to its drill-down.
- Keep a single accent. If a second colour is tempting, it is probably a data series and belongs in the chart palette.
- Use the `figure` utility for every standalone headline number and `num` for numbers inside sentences.
- Write labels as plain nouns ("Revenue", "Churn rate"), sentence case, with no trailing colon.
- Test every screen in both themes and at 360, 768, 1280 and 1440px.

**Don't** (generic AI-dashboard tells)
- No purple-blue gradient hero, no gradient text, no glowing orbs, no glassmorphism or backdrop blur.
- No row of five identical floating KPI cards with big icons in coloured circles; KPIs live in the ledger strip.
- No "3 equal cards" feature grids, no centred hero headings in the app.
- No Inter, no Geist, no serif fonts, no italic headings.
- No uppercase wide-tracked eyebrows over every section, and no decorative status dots.
- No emoji, no sparkle "AI" icon, no chat bubbles or typing dots for Ask Pulse.
- No dual-axis charts, pie or donut charts for more than 3 parts, 3D, rainbow scales, or vertical gridlines.
- No colour-only meaning: every delta has an arrow and a sign, every series has a legend or a direct label.
- No red or green as data-series colours; they are reserved for good and bad deltas.
- No em dashes in UI copy. Use a period, a comma or "to" ("Jan to Mar").
- No fake-precise filler numbers in empty states or placeholders.
