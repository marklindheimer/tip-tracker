import { addDays, formatRange, monthOf, yearOf, type IsoDate } from "./dates.ts";
import { replaceWeekHoursFromStub } from "./hoursBackfill.ts";
import type { Cents, HoursHundredths } from "./money.ts";
import type { Shift } from "./models.ts";
import { tipshareCents, type TipshareConfig, DEFAULT_TIPSHARE_CONFIG } from "./tipshare.ts";
import { describeStubPickup, formatPayWeek, payWeekForDate, stubPickupStatus, type PayWeek } from "./weeks.ts";

/**
 * Fake sample pay stubs. Every amount is made up.
 * A later stub entered for any week uses the same shape and overrides that week.
 */
export type WeekStubRecord = {
  id: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  source: "stub";
  regularHoursHundredths: HoursHundredths;
  overtimeHoursHundredths: HoursHundredths;
  totalHoursHundredths: HoursHundredths;
  nonCashTipsCents: Cents;
  tipShareContributionCents: Cents;
  transferTipContributionCents: Cents;
  healthInsuranceCents: Cents;
  netCents: Cents;
  /** Monday date printed on the stub. Not payday. */
  adviceDate: IsoDate | null;
};

export const SAMPLE_WEEK_STUBS: readonly WeekStubRecord[] = [
  {
    id: "sample-2026-01-07",
    periodStart: "2026-01-07",
    periodEnd: "2026-01-13",
    source: "stub",
    regularHoursHundredths: 4000,
    overtimeHoursHundredths: 0,
    totalHoursHundredths: 4000,
    nonCashTipsCents: 100000,
    tipShareContributionCents: 10000,
    transferTipContributionCents: 0,
    healthInsuranceCents: 10000,
    netCents: 80000,
    adviceDate: null,
  },
  {
    id: "sample-2026-01-14",
    periodStart: "2026-01-14",
    periodEnd: "2026-01-20",
    source: "stub",
    regularHoursHundredths: 3000,
    overtimeHoursHundredths: 0,
    totalHoursHundredths: 3000,
    nonCashTipsCents: 100000,
    tipShareContributionCents: 10000,
    transferTipContributionCents: 0,
    healthInsuranceCents: 10000,
    netCents: 70000,
    adviceDate: null,
  },
];

export function stubForWeek(weekStart: IsoDate, stubs: readonly WeekStubRecord[]): WeekStubRecord | null {
  return stubs.find((stub) => stub.periodStart === weekStart) ?? null;
}

/**
 * Split stub hours across a week's placeholder shifts. Weeks with no shifts
 * stay empty. Weeks that already have typed hours are left alone.
 */
export function applyStubHours(shifts: readonly Shift[], stubs: readonly WeekStubRecord[]): Shift[] {
  let next = [...shifts];
  for (const stub of stubs) {
    const inWeek = next.filter((shift) => payWeekForDate(shift.date).start === stub.periodStart);
    if (inWeek.length === 0) continue;
    if (inWeek.some((shift) => !shift.hoursEstimated)) continue;
    next = applyStubHoursToEstimated(next, stub);
  }
  return next;
}

function applyStubHoursToEstimated(shifts: readonly Shift[], stub: WeekStubRecord): Shift[] {
  return replaceWeekHoursFromStub(shifts, stub.periodStart, stub.totalHoursHundredths);
}

export function upsertWeekStub(stubs: readonly WeekStubRecord[], record: WeekStubRecord): WeekStubRecord[] {
  const rest = stubs.filter((stub) => stub.periodStart !== record.periodStart);
  return [...rest, record];
}

export type WeekMoney = {
  week: PayWeek;
  enteredCardTipsCents: Cents;
  cardTipsCents: Cents;
  cardSource: "stub" | "entered";
  /** Entered minus stub. Positive means the entered shifts are higher than the stub. */
  cardDifferenceCents: Cents;
  tipshareCents: Cents;
  tipshareEstimateCents: Cents;
  tipshareSource: "stub" | "estimate";
  /** Estimate minus the stub line. Zero when the week has no stub. */
  tipshareDifferenceCents: Cents;
  hoursHundredths: HoursHundredths;
  hoursSource: "stub" | "estimated" | "entered" | "none";
  shiftCount: number;
};

export function weekMoney(
  weekShifts: readonly Shift[],
  stub: WeekStubRecord | null,
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): Omit<WeekMoney, "week"> {
  const enteredCardTipsCents = weekShifts.reduce((sum, shift) => sum + shift.cardTipsCents, 0);
  const enteredTransfer = weekShifts.reduce((sum, shift) => sum + shift.transferTipCents, 0);
  const cardTipsCents = stub ? stub.nonCashTipsCents : enteredCardTipsCents;
  const transfer = stub ? stub.transferTipContributionCents : enteredTransfer;
  const tipshareEstimateCents = tipshareCents(
    { cashTipsCents: 0, cardTipsCents, transferTipCents: transfer },
    config,
  );
  const authoritativeTipshareCents = stub ? stub.tipShareContributionCents : tipshareEstimateCents;
  const hoursFromShifts = weekShifts.reduce((sum, shift) => sum + shift.hoursHundredths, 0);
  let hoursSource: WeekMoney["hoursSource"] = "none";
  if (stub) hoursSource = "stub";
  else if (weekShifts.some((shift) => shift.hoursEstimated)) hoursSource = "estimated";
  else if (weekShifts.length > 0) hoursSource = "entered";
  return {
    enteredCardTipsCents,
    cardTipsCents,
    cardSource: stub ? "stub" : "entered",
    cardDifferenceCents: stub ? enteredCardTipsCents - stub.nonCashTipsCents : 0,
    tipshareCents: authoritativeTipshareCents,
    tipshareEstimateCents,
    tipshareSource: stub ? "stub" : "estimate",
    tipshareDifferenceCents: stub ? tipshareEstimateCents - stub.tipShareContributionCents : 0,
    hoursHundredths: stub ? stub.totalHoursHundredths : hoursFromShifts,
    hoursSource,
    shiftCount: weekShifts.length,
  };
}

export type MonthGap = {
  week: PayWeek;
  label: string;
  reason: string;
};

export type MonthRollup = {
  year: number;
  month: number;
  cardTipsCents: Cents;
  tipshareCents: Cents;
  hoursHundredths: HoursHundredths;
  cashTipsCents: Cents;
  gaps: MonthGap[];
};

/** Pay weeks that overlap a calendar month, including a stub-only week with no shifts. */
export function monthRollup(
  year: number,
  month: number,
  shifts: readonly Shift[],
  stubs: readonly WeekStubRecord[],
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
  today?: IsoDate,
): MonthRollup {
  const first = isoFirst(year, month);
  const last = isoLast(year, month);
  let cursor = payWeekForDate(first);
  let cardTipsCents = 0;
  let tipshareCents = 0;
  let hoursHundredths = 0;
  let cashTipsCents = 0;
  const gaps: MonthGap[] = [];
  while (cursor.start <= last) {
    const stub = stubForWeek(cursor.start, stubs);
    const weekShifts = shifts.filter((shift) => payWeekForDate(shift.date).start === cursor.start);
    const inMonth = weekShifts.filter((shift) => yearOf(shift.date) === year && monthOf(shift.date) === month);
    const entirelyInMonth = cursor.start >= first && cursor.end <= last;
    if (stub && entirelyInMonth) {
      const money = weekMoney(weekShifts, stub, config);
      cardTipsCents += money.cardTipsCents;
      tipshareCents += money.tipshareCents;
      hoursHundredths += money.hoursHundredths;
      cashTipsCents += inMonth.reduce((sum, shift) => sum + shift.cashTipsCents, 0);
    } else if (stub) {
      const money = weekMoney(inMonth, null, config);
      cardTipsCents += money.cardTipsCents;
      tipshareCents += money.tipshareCents;
      hoursHundredths += inMonth.reduce((sum, shift) => sum + shift.hoursHundredths, 0);
    } else if (inMonth.length === 0) {
      const spilled = cursor.start < first ? ` ${formatRange(first, cursor.end)} of this month falls in this pay week.` : "";
      gaps.push({
        week: cursor,
        label: formatPayWeek(cursor),
        reason: `No stub and no shifts.${spilled}`,
      });
    } else {
      const money = weekMoney(inMonth, null, config);
      cardTipsCents += money.cardTipsCents;
      tipshareCents += money.tipshareCents;
      hoursHundredths += money.hoursHundredths;
      cashTipsCents += inMonth.reduce((sum, shift) => sum + shift.cashTipsCents, 0);
      const pickup = today ? describeStubPickup(stubPickupStatus(cursor, today, false), cursor) : null;
      gaps.push({
        week: cursor,
        label: formatPayWeek(cursor),
        reason: pickup
          ? `${pickup} Hours are still a placeholder.`
          : "Shifts are logged, but this pay week has no stub yet. Hours are still a placeholder.",
      });
    }
    cursor = payWeekForDate(addDays(cursor.end, 1));
  }
  return { year, month, cardTipsCents, tipshareCents, hoursHundredths, cashTipsCents, gaps };
}

export function overallTotals(
  shifts: readonly Shift[],
  stubs: readonly WeekStubRecord[],
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): { cardTipsCents: Cents; tipshareCents: Cents; hoursHundredths: HoursHundredths; cashTipsCents: Cents } {
  const starts = new Set<string>();
  for (const shift of shifts) starts.add(payWeekForDate(shift.date).start);
  for (const stub of stubs) starts.add(stub.periodStart);
  let cardTipsCents = 0;
  let tipshareCents = 0;
  let hoursHundredths = 0;
  for (const start of starts) {
    const stub = stubForWeek(start, stubs);
    const weekShifts = shifts.filter((shift) => payWeekForDate(shift.date).start === start);
    const money = weekMoney(weekShifts, stub, config);
    cardTipsCents += money.cardTipsCents;
    tipshareCents += money.tipshareCents;
    hoursHundredths += money.hoursHundredths;
  }
  const cashTipsCents = shifts.reduce((sum, shift) => sum + shift.cashTipsCents, 0);
  return { cardTipsCents, tipshareCents, hoursHundredths, cashTipsCents };
}

function isoFirst(year: number, month: number): IsoDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

function isoLast(year: number, month: number): IsoDate {
  const next = month === 12 ? isoFirst(year + 1, 1) : isoFirst(year, month + 1);
  return addDays(next, -1);
}
