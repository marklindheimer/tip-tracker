import type { PayStub, Shift } from "../src/models.ts";

/** A made-up stub. Not a real paycheck. */
export function sampleStub(overrides: Partial<PayStub> = {}): PayStub {
  return {
    id: "sample-stub",
    confirmed: true,
    periodStart: "2026-01-14",
    periodEnd: "2026-01-20",
    documentDate: null,
    regularHoursHundredths: 3000,
    regularRateCents: 1500,
    regularWagesCents: 45000,
    attireAllowanceCents: 0,
    nonCashTipsCents: 100000,
    tipShareContributionCents: 10000,
    transferTipContributionCents: 2000,
    grossCents: 90000,
    healthInsuranceCents: 10000,
    federalCents: 5000,
    medicareCents: 1000,
    socialSecurityCents: 4000,
    netCents: 70000,
    ytd: null,
    sourceFileName: null,
    ...overrides,
  };
}

export function shift(overrides: Partial<Shift> & Pick<Shift, "id" | "date">): Shift {
  return {
    cashTipsCents: 0,
    cardTipsCents: 0,
    hoursHundredths: 0,
    hoursEstimated: false,
    hoursSource: "entered",
    transferTipCents: 0,
    note: "",
    legacyTipsharePct: null,
    ...overrides,
  };
}
