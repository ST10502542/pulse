import { addDays, addMonths, latestCompleteMonth, latestCompleteWeek, monthEnd, monthStart } from "./dates";
import type { Range } from "./metrics";

export const PERIODS = { "1m": 1, "3m": 3, "12m": 12 } as const;
export type PeriodKey = keyof typeof PERIODS;
export type Period = {
  key: PeriodKey | "month" | "week";
  label: string;
  prevLabel: string;
  cur: Range;
  prev: Range;
  months: string[];
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const mon = (m: string) => MONTHS[Number(m.slice(5)) - 1];

function monthsLabel(first: string, last: string) {
  if (first === last) return `${FULL[Number(first.slice(5)) - 1]} ${first.slice(0, 4)}`;
  const fy = first.slice(0, 4);
  const ly = last.slice(0, 4);
  return fy === ly ? `${mon(first)} to ${mon(last)} ${ly}` : `${mon(first)} ${fy} to ${mon(last)} ${ly}`;
}

const span = (last: string, n: number) => {
  const first = addMonths(last, -(n - 1));
  return { first, last, range: { start: monthStart(first), end: monthEnd(last) } };
};

function build(key: Period["key"], last: string, n: number): Period {
  const cur = span(last, n);
  const prev = span(addMonths(last, -n), n);
  return {
    key,
    label: monthsLabel(cur.first, cur.last),
    prevLabel: monthsLabel(prev.first, prev.last),
    cur: cur.range,
    prev: prev.range,
    months: Array.from({ length: n }, (_, i) => addMonths(cur.first, i)),
  };
}

/** The n complete months ending at the latest complete month, vs the n months before. */
export const resolvePeriod = (key: PeriodKey, today: string): Period => build(key, latestCompleteMonth(today), PERIODS[key]);

/** A named month vs the month before. */
export const monthPeriod = (month: string): Period => build("month", month, 1);

const dayLabel = (start: string, end: string) => {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const s = `${MONTHS[sm - 1]} ${sd}`;
  return sy === ey ? `${s} to ${MONTHS[em - 1]} ${ed}, ${ey}` : `${s}, ${sy} to ${MONTHS[em - 1]} ${ed}, ${ey}`;
};

/** The latest complete Monday-Sunday week vs the week before. */
export function weekPeriod(today: string): Period {
  const w = latestCompleteWeek(today);
  const p = { start: addDays(w.start, -7), end: addDays(w.start, -1) };
  return {
    key: "week",
    label: dayLabel(w.start, w.end),
    prevLabel: dayLabel(p.start, p.end),
    cur: w,
    prev: p,
    months: [],
  };
}

export const parsePeriodKey = (v: unknown): PeriodKey =>
  typeof v === "string" && Object.hasOwn(PERIODS, v) ? (v as PeriodKey) : "1m";

/** "Sep 2026" for a YYYY-MM key. */
export const monthLabel = (m: string) => `${mon(m)} ${m.slice(0, 4)}`;
