import { addDays, type IsoDate } from "./dates.ts";
import { formatHours, type HoursHundredths } from "./money.ts";
import type { Shift } from "./models.ts";
import { formatPayWeek, payWeekForDate } from "./weeks.ts";

/**
 * Splits a period total into `count` parts that add back to the total.
 * Extra hundredths go to the earliest shifts. 35.00 hours across 3 shifts
 * is 11.67, 11.67, and 11.66.
 */
export function splitHoursEvenly(totalHundredths: number, count: number): HoursHundredths[] {
  if (!Number.isInteger(totalHundredths) || totalHundredths < 0) {
    throw new Error("Hours total must be zero or more");
  }
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error("Cannot split hours across no shifts");
  }
  const base = Math.floor(totalHundredths / count);
  const extra = totalHundredths - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1 : 0));
}

export type HoursBackfillRow = {
  id: string;
  date: IsoDate;
  weekStart: IsoDate;
  weekLabel: string;
  beforeHundredths: HoursHundredths;
  afterHundredths: HoursHundredths;
  hoursEstimated: boolean;
};

/**
 * One-time placeholder for imported periods whose hours are all zero.
 * Uses the weekly target passed in. Does nothing to a period that already has hours,
 * so running it again does not stack another 35.
 */
export function backfillZeroHourPeriods(
  shifts: readonly Shift[],
  hoursPerPeriodHundredths: number,
): { shifts: Shift[]; rows: HoursBackfillRow[] } {
  const byWeek = new Map<string, Shift[]>();
  for (const shift of shifts) {
    const start = payWeekForDate(shift.date).start;
    const list = byWeek.get(start) ?? [];
    list.push(shift);
    byWeek.set(start, list);
  }
  const assigned = new Map<string, HoursHundredths>();
  for (const group of byWeek.values()) {
    if (group.some((shift) => shift.hoursHundredths !== 0 || shift.hoursEstimated)) continue;
    const ordered = [...group].sort(compareShifts);
    const parts = splitHoursEvenly(hoursPerPeriodHundredths, ordered.length);
    ordered.forEach((shift, index) => assigned.set(shift.id, parts[index]));
  }
  const rows: HoursBackfillRow[] = [];
  const next = shifts.map((shift) => {
    const hours = assigned.get(shift.id);
    if (hours == null) return shift;
    const week = payWeekForDate(shift.date);
    rows.push({
      id: shift.id,
      date: shift.date,
      weekStart: week.start,
      weekLabel: formatPayWeek(week),
      beforeHundredths: shift.hoursHundredths,
      afterHundredths: hours,
      hoursEstimated: true,
    });
    return { ...shift, hoursHundredths: hours, hoursEstimated: true, hoursSource: "estimated" as const };
  });
  rows.sort((a, b) => compareDated(a, b));
  return { shifts: next, rows };
}

/** A stub's weekly hours replace that week's placeholder and clear the estimate. */
export function replaceWeekHoursFromStub(
  shifts: readonly Shift[],
  periodStart: IsoDate,
  stubHoursHundredths: number,
): Shift[] {
  const week = payWeekForDate(periodStart);
  if (week.start !== periodStart) {
    throw new Error("Stub hours must be applied to the Wednesday that starts the pay week");
  }
  const inWeek = shifts.filter((shift) => payWeekForDate(shift.date).start === periodStart).sort(compareShifts);
  if (inWeek.length === 0) return [...shifts];
  if (stubHoursHundredths <= 0) throw new Error("Hours are required");
  const parts = splitHoursEvenly(stubHoursHundredths, inWeek.length);
  const assigned = new Map(inWeek.map((shift, index) => [shift.id, parts[index]]));
  return shifts.map((shift) => {
    const hours = assigned.get(shift.id);
    if (hours == null) return shift;
    return { ...shift, hoursHundredths: hours, hoursEstimated: false, hoursSource: "stub" as const };
  });
}

/** Editing one shift's hours clears only that shift's estimate. */
export function updateShiftHours(shift: Shift, hoursHundredths: number): Shift {
  if (!Number.isInteger(hoursHundredths) || hoursHundredths <= 0) {
    throw new Error("Hours are required");
  }
  return { ...shift, hoursHundredths, hoursEstimated: false, hoursSource: "entered" as const };
}

export function previousPayWeek(date: IsoDate) {
  return payWeekForDate(addDays(payWeekForDate(date).start, -1));
}

export function describeBackfill(row: HoursBackfillRow): string {
  return `${row.date}: ${formatHours(row.beforeHundredths)} → ${formatHours(row.afterHundredths)} estimated`;
}

function compareShifts(a: Shift, b: Shift): number {
  return compareDated(a, b);
}

function compareDated(a: { date: string; id: string }, b: { date: string; id: string }): number {
  return a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1;
}
