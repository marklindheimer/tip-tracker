/**
 * Defaults for the sample app. Change them here rather than scattering literals
 * through the pay rules.
 */

/** Weekly hours target. A setting, not a number buried in the week view. 35.00 hours. */
export const DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS = 3500;

/** Sample health deduction before any confirmed stub. $100.00. */
export const DEFAULT_HEALTH_DEDUCTION_CENTS = 10000;

/** Sample hourly wage used only for estimated weeks. $15.00. */
export const DEFAULT_WAGE_RATE_CENTS = 1500;

/** Sample tax-export year. */
export const TAX_EXPORT_YEAR = 2026;

/** Deposit is the Thursday after the Tuesday, about 5:30 PM Central. */
export const DEPOSIT_TIME = "17:30";
export const DEPOSIT_TIME_ZONE = "America/Chicago";

export const APP_NAME = "Tip Tracker";

/** A wage gap flags only above this many cents. */
export const WAGE_GAP_TOLERANCE_CENTS = 1;
