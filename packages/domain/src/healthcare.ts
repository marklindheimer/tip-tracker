import { DEFAULT_HEALTH_DEDUCTION_CENTS } from "./defaults.ts";
import type { IsoDate } from "./dates.ts";
import type { Cents } from "./money.ts";
import type { PayStub } from "./models.ts";

/**
 * Health deduction in force for a week.
 * A newer stub changes that week and later weeks. Earlier weeks keep the previous figure.
 * Unconfirmed stubs are ignored. With no confirmed stub yet, the default is $100.00.
 */
export function healthcareForWeek(weekStart: IsoDate, stubs: readonly PayStub[]): Cents {
  const prior = stubs
    .filter((stub) => stub.confirmed && stub.periodStart <= weekStart)
    .sort((a, b) => (a.periodStart < b.periodStart ? 1 : a.periodStart > b.periodStart ? -1 : 0));
  return prior[0]?.healthInsuranceCents ?? DEFAULT_HEALTH_DEDUCTION_CENTS;
}
