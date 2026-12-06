import { monthOf, yearOf, type IsoDate } from "./dates.ts";
import { DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS } from "./defaults.ts";
import { hoursStanding, type HoursStanding } from "./hours.ts";
import { centsPerHour, type Cents, type HoursHundredths } from "./money.ts";
import type { PayStub, Shift } from "./models.ts";
import {
  DEFAULT_TIPSHARE_CONFIG,
  describeTipshare,
  quoteForShift,
  tipshareRate,
  type TipshareConfig,
} from "./tipshare.ts";
import { stubForWeek, weekMoney, type WeekStubRecord } from "./weekStubs.ts";
import { healthcareForWeek } from "./healthcare.ts";
import { formatDeposit, formatPayWeek, payWeekForDate, type PayWeek } from "./weeks.ts";

export type TipTotals = {
  shiftCount: number;
  cashTipsCents: Cents;
  cardTipsCents: Cents;
  grossTipsCents: Cents;
  tipshareCents: Cents;
  netTipsCents: Cents;
  hoursHundredths: HoursHundredths;
  tipsPerHourCents: Cents | null;
  netTipsPerHourCents: Cents | null;
};

export function summarizeShifts(
  shifts: readonly Shift[],
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): TipTotals {
  let cashTipsCents = 0;
  let cardTipsCents = 0;
  let tipshareCents = 0;
  let hoursHundredths = 0;
  for (const shift of shifts) {
    cashTipsCents += shift.cashTipsCents;
    cardTipsCents += shift.cardTipsCents;
    tipshareCents += quoteForShift(shift, config).amountCents;
    hoursHundredths += shift.hoursHundredths;
  }
  const gross = cashTipsCents + cardTipsCents;
  const net = gross - tipshareCents;
  return {
    shiftCount: shifts.length,
    cashTipsCents,
    cardTipsCents,
    grossTipsCents: gross,
    tipshareCents,
    netTipsCents: net,
    hoursHundredths,
    tipsPerHourCents: centsPerHour(gross, hoursHundredths),
    netTipsPerHourCents: centsPerHour(net, hoursHundredths),
  };
}

export type WeekSummary = {
  week: PayWeek;
  label: string;
  depositLabel: string;
  shifts: Shift[];
  totals: TipTotals;
  tipshareRate: number;
  tipshareSource: "estimate" | "stub";
  tipshareLabel: string;
  tipshareDescription: string;
  tipshareCents: Cents;
  tipshareEstimateCents: Cents;
  tipshareDifferenceCents: Cents;
  enteredCardTipsCents: Cents;
  cardTipsCents: Cents;
  cardSource: "stub" | "entered";
  cardDifferenceCents: Cents;
  hoursSourceLabel: string;
  healthcareCents: Cents;
  hoursStanding: HoursStanding;
  /** At least one shift in the week still carries placeholder hours. */
  hoursEstimated: boolean;
  /** More than one shift shares a date. */
  duplicateDay: boolean;
};

export type WeekListOptions = {
  today?: IsoDate;
  hoursTargetHundredths?: number;
  tipshare?: TipshareConfig;
  weekStubs?: readonly WeekStubRecord[];
};

export function weeklySummaries(
  shifts: readonly Shift[],
  stubs: readonly PayStub[],
  options: WeekListOptions = {},
): WeekSummary[] {
  const config = options.tipshare ?? DEFAULT_TIPSHARE_CONFIG;
  const target = options.hoursTargetHundredths ?? DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS;
  const weekStubs = options.weekStubs ?? [];
  const groups = new Map<string, Shift[]>();
  for (const shift of shifts) {
    const start = payWeekForDate(shift.date).start;
    const list = groups.get(start) ?? [];
    list.push(shift);
    groups.set(start, list);
  }
  for (const stub of stubs) {
    if (stub.confirmed && !groups.has(stub.periodStart)) {
      groups.set(stub.periodStart, []);
    }
  }
  for (const weekStub of weekStubs) {
    if (!groups.has(weekStub.periodStart)) groups.set(weekStub.periodStart, []);
  }
  if (options.today) {
    const current = payWeekForDate(options.today).start;
    if (!groups.has(current)) groups.set(current, []);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([start, weekShifts]) => {
      const week = payWeekForDate(start);
      const ordered = [...weekShifts].sort((a, b) =>
        a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? 1 : -1,
      );
      const totals = summarizeShifts(ordered, config);
      const stub = stubForWeek(start, weekStubs);
      const money = weekMoney(ordered, stub, config);
      const hoursSourceLabel = money.hoursSource === "stub" && ordered.length === 0
        ? "from pay stub, no shifts logged"
        : money.hoursSource === "stub"
          ? "from pay stub"
          : money.hoursSource === "estimated"
            ? "estimate"
            : "entered";
      return {
        week,
        label: formatPayWeek(week),
        depositLabel: formatDeposit(week),
        shifts: ordered,
        totals,
        tipshareRate: tipshareRate(config),
        tipshareSource: money.tipshareSource,
        tipshareLabel: money.tipshareSource === "stub" ? "from pay stub" : "estimate",
        tipshareDescription: describeTipshare(config),
        tipshareCents: money.tipshareCents,
        tipshareEstimateCents: money.tipshareEstimateCents,
        tipshareDifferenceCents: money.tipshareDifferenceCents,
        enteredCardTipsCents: money.enteredCardTipsCents,
        cardTipsCents: money.cardTipsCents,
        cardSource: money.cardSource,
        cardDifferenceCents: money.cardDifferenceCents,
        hoursSourceLabel,
        healthcareCents: stub ? stub.healthInsuranceCents : healthcareForWeek(start, stubs),
        hoursEstimated: ordered.some((shift) => shift.hoursEstimated),
        duplicateDay: new Set(ordered.map((shift) => shift.date)).size !== ordered.length,
        hoursStanding: hoursStanding({
          hoursHundredths: money.hoursHundredths,
          targetHundredths: target,
          weekStart: week.start,
          weekEnd: week.end,
          today: options.today,
        }),
      };
    });
}

export function shiftsInMonth(
  shifts: readonly Shift[],
  year: number,
  month: number,
): Shift[] {
  return shifts.filter((shift) => yearOf(shift.date) === year && monthOf(shift.date) === month);
}

export function shiftsInYear(shifts: readonly Shift[], year: number): Shift[] {
  return shifts.filter((shift) => yearOf(shift.date) === year);
}

export function monthlySummary(
  shifts: readonly Shift[],
  stubs: readonly PayStub[],
  year: number,
  month: number,
  options?: { tipshare?: TipshareConfig },
): TipTotals {
  return summarizeShifts(shiftsInMonth(shifts, year, month), options?.tipshare);
}

export function ytdSummary(
  shifts: readonly Shift[],
  stubs: readonly PayStub[],
  year: number,
  options?: { tipshare?: TipshareConfig },
): TipTotals {
  return summarizeShifts(shiftsInYear(shifts, year), options?.tipshare);
}
