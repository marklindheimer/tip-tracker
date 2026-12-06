import { parseIsoDate, type IsoDate } from "./dates.ts";
import { isPayWeek } from "./weeks.ts";
import { assertCents, type Cents, type HoursHundredths } from "./money.ts";

export type Shift = {
  id: string;
  date: IsoDate;
  cashTipsCents: Cents;
  cardTipsCents: Cents;
  hoursHundredths: HoursHundredths;
  /** True only for the temporary placeholder split. Stub hours and typed hours are false. */
  hoursEstimated: boolean;
  /** Where the hours figure came from. Stub weeks are labeled "from pay stub". */
  hoursSource: "entered" | "estimated" | "stub";
  /** Weekly or nightly transfer tip included in the tipshare base. Zero when none was entered. */
  transferTipCents: Cents;
  note: string;
  /** The live app's per-shift percent. Not used by the current formula. */
  legacyTipsharePct: number | null;
};

export type StubAmounts = {
  regularHoursHundredths: HoursHundredths;
  regularRateCents: Cents;
  regularWagesCents: Cents;
  attireAllowanceCents: Cents;
  nonCashTipsCents: Cents;
  tipShareContributionCents: Cents;
  transferTipContributionCents: Cents;
  grossCents: Cents;
  healthInsuranceCents: Cents;
  federalCents: Cents;
  medicareCents: Cents;
  socialSecurityCents: Cents;
  netCents: Cents;
};

export type StubYtd = Partial<StubAmounts>;

export type PayStub = StubAmounts & {
  id: string;
  confirmed: boolean;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  /** Monday advice date printed on the stub, when known. Not payday. */
  documentDate: IsoDate | null;
  ytd: StubYtd | null;
  sourceFileName: string | null;
};

export function createShift(input: {
  id: string;
  date: string;
  cashTipsCents: number;
  cardTipsCents: number;
  hoursHundredths: number;
  transferTipCents?: number;
  note?: string;
  legacyTipsharePct?: number | null;
  hoursEstimated?: boolean;
  hoursSource?: "entered" | "estimated" | "stub";
  /** Legacy import only. The shift form does not set this. */
  allowZeroHours?: boolean;
}): Shift {
  const id = input.id.trim();
  if (!id) throw new Error("Shift id is required");
  parseIsoDate(input.date);
  const transferTipCents = input.transferTipCents ?? 0;
  if (input.cashTipsCents < 0 || input.cardTipsCents < 0 || transferTipCents < 0) {
    throw new Error("Tips cannot be negative");
  }
  if (!Number.isInteger(input.hoursHundredths) || input.hoursHundredths < 0) {
    throw new Error("Invalid hours");
  }
  if (!input.allowZeroHours && input.hoursHundredths <= 0) {
    throw new Error("Hours are required");
  }
  return {
    id,
    date: input.date,
    cashTipsCents: assertCents(input.cashTipsCents, "cash tips"),
    cardTipsCents: assertCents(input.cardTipsCents, "card tips"),
    hoursHundredths: input.hoursHundredths,
    hoursSource: input.hoursSource ?? (input.hoursEstimated ? "estimated" : "entered"),
    hoursEstimated: (input.hoursSource ?? (input.hoursEstimated ? "estimated" : "entered")) === "estimated",
    transferTipCents: assertCents(transferTipCents, "transfer tip"),
    note: input.note?.trim() ?? "",
    legacyTipsharePct: input.legacyTipsharePct ?? null,
  };
}

export function grossTipsCents(shift: Shift): Cents {
  return shift.cashTipsCents + shift.cardTipsCents;
}

export function assertPayStubPeriod(stub: Pick<PayStub, "periodStart" | "periodEnd">): void {
  if (!isPayWeek(stub.periodStart, stub.periodEnd)) {
    throw new Error(`Stub period must be Wednesday–Tuesday: ${stub.periodStart}–${stub.periodEnd}`);
  }
}
