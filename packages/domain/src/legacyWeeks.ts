import { addDays, formatRange, weekday, type IsoDate } from "./dates.ts";

export type LegacyWeek = {
  /** Thursday the live app used as the week key. */
  key: IsoDate;
  start: IsoDate;
  end: IsoDate;
};

/**
 * Friday–Thursday week used by an older version of this tracker.
 * A comment in that version said Wednesday. The function that runs does not.
 * Civil dates replace `toISOString`, which can move the calendar day.
 */
export function legacyWeekForDate(date: IsoDate): LegacyWeek {
  const daysToThursday = (4 - weekday(date) + 7) % 7;
  const end = addDays(date, daysToThursday);
  return {
    key: end,
    start: addDays(end, -6),
    end,
  };
}

export function formatLegacyWeek(week: LegacyWeek): string {
  return formatRange(week.start, week.end);
}
