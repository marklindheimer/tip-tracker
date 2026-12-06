export type Cents = number;
export type HoursHundredths = number;

export function assertCents(value: number, label = "money"): Cents {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be integer cents`);
  }
  return value;
}

export function dollarsToCents(dollars: number): Cents {
  if (!Number.isFinite(dollars)) {
    throw new Error("Invalid amount");
  }
  return Math.round(dollars * 100);
}

/** Accepts 12.5, $1,000.00, -$10.00, and ($100.00). */
export function parseMoney(input: string): Cents {
  const trimmed = input.trim();
  const wrapped = /^\(.*\)$/.test(trimmed);
  const negative = wrapped || trimmed.startsWith("-");
  const numeric = trimmed.replace(/[$,()\s]/g, "").replace(/^-/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(numeric)) {
    throw new Error(`Invalid amount: ${input}`);
  }
  const cents = dollarsToCents(Number(numeric));
  return negative ? -cents : cents;
}

export function formatCents(cents: Cents): string {
  assertCents(cents);
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const rest = absolute % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${String(rest).padStart(2, "0")}`;
}

export function hoursToHundredths(hours: number): HoursHundredths {
  if (!Number.isFinite(hours) || hours < 0) {
    throw new Error("Invalid hours");
  }
  return Math.round(hours * 100);
}

export function formatHours(hundredths: HoursHundredths): string {
  if (!Number.isInteger(hundredths) || hundredths < 0) {
    throw new Error("Invalid hours");
  }
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

/** Cents earned per hour. Null when no hours were logged. */
export function centsPerHour(cents: Cents, hoursHundredths: HoursHundredths): Cents | null {
  if (hoursHundredths <= 0) return null;
  return Math.round((cents * 100) / hoursHundredths);
}
