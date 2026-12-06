import { addDays, formatLongDate, formatRange, weekday, type IsoDate } from "./dates.ts";
import { DEPOSIT_TIME, DEPOSIT_TIME_ZONE } from "./defaults.ts";

export type PayWeek = {
  start: IsoDate;
  end: IsoDate;
  /** Thursday the server picks up the stub. A Monday printed on a stub is not this date. */
  depositDate: IsoDate;
  depositTime: typeof DEPOSIT_TIME;
  depositTimeZone: typeof DEPOSIT_TIME_ZONE;
};

export type StubPickup = "have-stub" | "in-progress" | "before-pickup" | "waiting";

/** Wednesday through Tuesday that contains the shift date. */
export function payWeekForDate(date: IsoDate): PayWeek {
  const sinceWednesday = (weekday(date) - 3 + 7) % 7;
  const start = addDays(date, -sinceWednesday);
  const end = addDays(start, 6);
  return {
    start,
    end,
    depositDate: addDays(end, 2),
    depositTime: DEPOSIT_TIME,
    depositTimeZone: DEPOSIT_TIME_ZONE,
  };
}

export function isPayWeek(start: IsoDate, end: IsoDate): boolean {
  return weekday(start) === 3 && end === addDays(start, 6);
}

/** The stub week whose deposit Thursday is `deposit`. */
export function payWeekFromDepositThursday(deposit: IsoDate): PayWeek {
  if (weekday(deposit) !== 4) {
    throw new Error(`Deposit date must be a Thursday: ${deposit}`);
  }
  return payWeekForDate(addDays(deposit, -2));
}

export function formatPayWeek(week: PayWeek): string {
  return formatRange(week.start, week.end);
}

export function formatDeposit(week: PayWeek): string {
  return `Paid ${formatLongDate(week.depositDate)}, ~5:30 PM CT`;
}

/** Stub is not available until payday Thursday. Wednesday is after the week ends and before pickup. */
export function stubPickupStatus(week: PayWeek, today: IsoDate, hasStub: boolean): StubPickup {
  if (hasStub) return "have-stub";
  if (today <= week.end) return "in-progress";
  if (today < week.depositDate) return "before-pickup";
  return "waiting";
}

export function describeStubPickup(status: StubPickup, week: PayWeek): string | null {
  if (status === "before-pickup") return `Stub pickup is ${formatLongDate(week.depositDate)}.`;
  if (status === "waiting") return "Waiting for stub.";
  return null;
}

export function samePayWeek(a: PayWeek, b: PayWeek): boolean {
  return a.start === b.start && a.end === b.end;
}
