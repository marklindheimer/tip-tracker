import type { IsoDate } from "./dates.ts";
import { formatHours, type HoursHundredths } from "./money.ts";

export type HoursStandingState = "upcoming" | "in-progress" | "met" | "short";

export type HoursStanding = {
  state: HoursStandingState;
  hoursHundredths: HoursHundredths;
  targetHundredths: HoursHundredths;
  /** Hours still needed to reach the target. Zero when the target is already met. */
  shortfallHundredths: HoursHundredths;
};

/**
 * A finished week under the target is `short`.
 * The week that contains `today` stays `in-progress` and reports hours so far.
 */
export function hoursStanding(input: {
  hoursHundredths: number;
  targetHundredths: number;
  weekStart: IsoDate;
  weekEnd: IsoDate;
  today?: IsoDate;
}): HoursStanding {
  if (!Number.isInteger(input.targetHundredths) || input.targetHundredths < 0) {
    throw new Error("Hours target must be zero or more");
  }
  const shortfallHundredths = Math.max(0, input.targetHundredths - input.hoursHundredths);
  const base = {
    hoursHundredths: input.hoursHundredths,
    targetHundredths: input.targetHundredths,
    shortfallHundredths,
  };
  if (!input.today || input.today > input.weekEnd) {
    return { ...base, state: shortfallHundredths === 0 ? "met" : "short" };
  }
  if (input.today < input.weekStart) {
    return { ...base, state: "upcoming" };
  }
  return { ...base, state: "in-progress" };
}

export function describeHoursStanding(standing: HoursStanding): string {
  const hours = formatHours(standing.hoursHundredths);
  const target = formatHours(standing.targetHundredths);
  const short = formatHours(standing.shortfallHundredths);
  if (standing.state === "in-progress") {
    return shortfallIsZero(standing)
      ? `${hours} so far, target ${target} already met`
      : `${hours} so far, ${short} to reach ${target}`;
  }
  if (standing.state === "short") {
    return `${hours} this week, ${short} under the ${target} target`;
  }
  if (standing.state === "met") {
    return `${hours} this week, target ${target} met`;
  }
  return `${hours} logged, week has not started`;
}

function shortfallIsZero(standing: HoursStanding): boolean {
  return standing.shortfallHundredths === 0;
}
