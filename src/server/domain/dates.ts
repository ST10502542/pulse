export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The IANA zone list the settings page offers (`UTC` is not always in supportedValuesOf). */
export const IANA_ZONES: ReadonlySet<string> = new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);
/** Stricter than isValidTimeZone, which also accepts aliases like "est" and offsets. */
export const isIanaTimeZone = (tz: string) => IANA_ZONES.has(tz);

// Constructing a formatter costs ~70µs; dashboard aggregates call dateIn per row, so cache one per timezone.
const formatters = new Map<string, Intl.DateTimeFormat>();

/** Today's calendar date (YYYY-MM-DD) in the given IANA timezone. */
export function todayIn(tz: string, now: Date = new Date()) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(tz, f); // only valid IANA zones reach here (constructor throws otherwise), so the map is bounded
  }
  return f.format(now);
}

export const dateIn = (tz: string, ms: number) => todayIn(tz, new Date(ms));

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday to Sunday week containing `today`. */
export function weekBounds(today: string) {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const start = addDays(today, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}

export const monthKey = (date: string) => date.slice(0, 7);

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

export const monthStart = (month: string) => `${month}-01`;

/** Last calendar date of a YYYY-MM month (day 0 of the next month). */
export function monthEnd(month: string) {
  return addDays(monthStart(addMonths(month, 1)), -1);
}

export const latestCompleteMonth = (today: string) => addMonths(monthKey(today), -1);

/** The Monday-Sunday week before the one containing `today`. */
export const latestCompleteWeek = (today: string) => weekBounds(addDays(today, -7));
