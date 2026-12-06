export type IsoDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function parseIsoDate(value: string): { year: number; month: number; day: number } {
  const match = ISO_DATE.exec(value);
  if (!match) {
    throw new Error(`Invalid date: ${value}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error(`Invalid date: ${value}`);
  }
  return { year, month, day };
}

export function isoDate(year: number, month: number, day: number): IsoDate {
  const utc = new Date(Date.UTC(year, month - 1, day));
  const text = [
    String(utc.getUTCFullYear()).padStart(4, "0"),
    String(utc.getUTCMonth() + 1).padStart(2, "0"),
    String(utc.getUTCDate()).padStart(2, "0"),
  ].join("-");
  parseIsoDate(text);
  return text;
}

/** Whole days, using the civil calendar. Negative days move backward. */
export function addDays(date: IsoDate, days: number): IsoDate {
  const { year, month, day } = parseIsoDate(date);
  return isoDate(year, month, day + days);
}

/** 0 Sunday … 6 Saturday, for the civil date. */
export function weekday(date: IsoDate): number {
  const { year, month, day } = parseIsoDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function weekdayName(date: IsoDate): string {
  return WEEKDAYS[weekday(date)];
}

export function yearOf(date: IsoDate): number {
  return parseIsoDate(date).year;
}

export function monthOf(date: IsoDate): number {
  return parseIsoDate(date).month;
}

export function formatMonthDay(date: IsoDate): string {
  const { month, day } = parseIsoDate(date);
  return `${MONTHS[month - 1]} ${day}`;
}

export function formatRange(start: IsoDate, end: IsoDate): string {
  const a = parseIsoDate(start);
  const b = parseIsoDate(end);
  if (a.year === b.year && a.month === b.month) {
    return `${MONTHS[a.month - 1]} ${a.day}–${b.day}, ${a.year}`;
  }
  if (a.year === b.year) {
    return `${MONTHS[a.month - 1]} ${a.day}–${MONTHS[b.month - 1]} ${b.day}, ${a.year}`;
  }
  return `${MONTHS[a.month - 1]} ${a.day}, ${a.year}–${MONTHS[b.month - 1]} ${b.day}, ${b.year}`;
}

export function formatLongDate(date: IsoDate): string {
  const { year } = parseIsoDate(date);
  return `${weekdayName(date)}, ${formatMonthDay(date)}, ${year}`;
}

/** Calendar date in a time zone. `now` is injectable so tests do not depend on the clock. */
export function civilToday(timeZone: string, now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error(`Could not read the date in ${timeZone}`);
  return `${year}-${month}-${day}`;
}
