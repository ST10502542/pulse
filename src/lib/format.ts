/** `$1,234,567.89`: always two decimals. */
export function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    cents / 100,
  );
}

/** Axis-friendly money from cents: $0, $25K, $1.2M. */
export function compactMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(cents / 100);
}

/** Headline money from cents with 3 significant digits: "$2.04M", "$812K", "$9.40K", "$12.34" (exact below $999.50). */
export function figureMoney(cents: number) {
  if (Math.abs(cents) < 99_950) return formatMoney(cents);
  const v = Math.abs(cents) / 100;
  const units = [[1, ""], [1e3, "K"], [1e6, "M"], [1e9, "B"]] as const;
  let i = units.findLastIndex(([size]) => v >= size);
  if (i < 0) i = 0;
  // 999.6K rounds to 1000 -> promote to $1.00M
  if (i < 3 && Number((v / units[i][0]).toPrecision(3)) >= 1000) i++;
  return `${cents < 0 ? "-" : ""}$${(v / units[i][0]).toPrecision(3)}${units[i][1]}`;
}

/** Symmetric one-decimal rounding: -8.45 -> -8.5 and 8.45 -> 8.5. */
export const round1 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 10)) / 10;
/** "17", "8.4", "0" (the + 0 turns -0 into 0). */
export const fmtNum1 = (x: number) => String(round1(x) + 0);
export const fmtPct = (x: number) => `${fmtNum1(x)}%`;

/** "n/a" | "0%" | "+8.4%" | "-8.4%". The sign comes from the rounded value. */
export function fmtChange(x: number | null) {
  if (x === null) return "n/a";
  const r = round1(x) + 0;
  return r === 0 ? "0%" : `${r > 0 ? "+" : "-"}${fmtNum1(Math.abs(r))}%`;
}

/** "n/a" | "+1.7 pts" | "-0.3 pts" | "0 pts". */
export function fmtPts(x: number | null) {
  if (x === null) return "n/a";
  const r = round1(x) + 0;
  return r === 0 ? "0 pts" : `${r > 0 ? "+" : "-"}${fmtNum1(Math.abs(r))} pts`;
}

/** "3.1% → 4.8% (+1.7 pts)", with "n/a" for null parts. */
export function fmtRateChange(prev: number | null, cur: number | null) {
  const p = prev === null ? "n/a" : fmtPct(prev);
  const c = cur === null ? "n/a" : fmtPct(cur);
  return `${p} → ${c} (${fmtPts(prev === null || cur === null ? null : cur - prev)})`;
}

/** Date-only strings have no timezone; `tz` is accepted for call-site symmetry. */
export function formatDate(date: string, tz?: string) {
  void tz;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function formatDateTime(ms: number, tz: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(ms));
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export function relativeTime(ms: number, now: number = Date.now()) {
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const diff = ms - now;
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) >= size) return rtf.format(Math.round(diff / size), unit);
  }
  return rtf.format(0, "second");
}
