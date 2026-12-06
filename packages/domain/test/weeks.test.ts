import assert from "node:assert/strict";
import test from "node:test";
import { parseIsoDate } from "../src/dates.ts";
import { formatLegacyWeek, legacyWeekForDate } from "../src/legacyWeeks.ts";
import {
  describeStubPickup,
  formatDeposit,
  formatPayWeek,
  isPayWeek,
  payWeekForDate,
  payWeekFromDepositThursday,
  stubPickupStatus,
} from "../src/weeks.ts";

test("Thursday Nov 5 is in the Nov 4-10 week and deposits Nov 12", () => {
  const week = payWeekForDate("2026-11-05");
  assert.equal(week.start, "2026-11-04");
  assert.equal(week.end, "2026-11-10");
  assert.equal(week.depositDate, "2026-11-12");
  assert.equal(week.depositTime, "17:30");
  assert.equal(week.depositTimeZone, "America/Chicago");
  assert.equal(formatPayWeek(week), "Nov 4–10, 2026");
  assert.equal(formatDeposit(week), "Paid Thu, Nov 12, 2026, ~5:30 PM CT");
});

test("Wednesday Nov 11 opens the next week", () => {
  const week = payWeekForDate("2026-11-11");
  assert.equal(week.start, "2026-11-11");
  assert.equal(week.end, "2026-11-17");
  assert.equal(week.depositDate, "2026-11-19");
});

test("Tuesday stays in the week that is ending", () => {
  const week = payWeekForDate("2026-11-10");
  assert.equal(week.start, "2026-11-04");
});

test("a shift on the Wednesday starts that week", () => {
  const week = payWeekForDate("2026-11-04");
  assert.equal(week.start, "2026-11-04");
  assert.equal(week.end, "2026-11-10");
  assert.equal(isPayWeek(week.start, week.end), true);
});

test("deposit Thursday Nov 12 points back at Nov 4-10", () => {
  const week = payWeekFromDepositThursday("2026-11-12");
  assert.equal(week.start, "2026-11-04");
  assert.equal(week.end, "2026-11-10");
});

test("a finished week is not waiting for the stub until Thursday pickup", () => {
  const week = payWeekForDate("2026-12-01");
  assert.equal(week.depositDate, "2026-12-03");
  assert.equal(stubPickupStatus(week, "2026-12-01", false), "in-progress");
  assert.equal(stubPickupStatus(week, "2026-12-02", false), "before-pickup");
  assert.equal(describeStubPickup("before-pickup", week), "Stub pickup is Thu, Dec 3, 2026.");
  assert.equal(stubPickupStatus(week, "2026-12-03", false), "waiting");
  assert.equal(describeStubPickup("waiting", week), "Waiting for stub.");
  assert.equal(stubPickupStatus(week, "2026-12-06", true), "have-stub");
});

test("a document date that is not Thursday is not a deposit", () => {
  assert.throws(() => payWeekFromDepositThursday("2026-11-16"), /Thursday/);
});

test("a week can cross the new year", () => {
  const week = payWeekForDate("2026-12-31");
  assert.equal(week.start, "2026-12-30");
  assert.equal(week.end, "2027-01-05");
  assert.equal(week.depositDate, "2027-01-07");
  assert.equal(formatPayWeek(week), "Dec 30, 2026–Jan 5, 2027");
});

test("invalid civil dates are rejected", () => {
  assert.throws(() => parseIsoDate("2026-02-31"), /Invalid date/);
  assert.throws(() => parseIsoDate("11/05/2026"), /Invalid date/);
});

test("an older Friday-Thursday grouping covers five sample weeks", () => {
  const ranges: Array<[string, string, string]> = [
    ["2026-11-06", "2026-11-06", "2026-11-12"],
    ["2026-11-13", "2026-11-13", "2026-11-19"],
    ["2026-11-20", "2026-11-20", "2026-11-26"],
    ["2026-11-27", "2026-11-27", "2026-12-03"],
    ["2026-12-04", "2026-12-04", "2026-12-10"],
  ];
  for (const [inside, start, end] of ranges) {
    const week = legacyWeekForDate(inside);
    assert.equal(week.start, start, inside);
    assert.equal(week.end, end, inside);
    assert.equal(week.key, end, inside);
  }
});

test("Friday-Thursday grouping keeps a Thursday with the week that ends that day", () => {
  const cases: Array<[string, string, string]> = [
    ["2026-10-30", "2026-10-30", "2026-11-05"],
    ["2026-11-04", "2026-10-30", "2026-11-05"],
    ["2026-11-05", "2026-10-30", "2026-11-05"],
    ["2026-11-10", "2026-11-06", "2026-11-12"],
    ["2026-11-11", "2026-11-06", "2026-11-12"],
    ["2026-11-12", "2026-11-06", "2026-11-12"],
    ["2026-11-19", "2026-11-13", "2026-11-19"],
    ["2026-12-03", "2026-11-27", "2026-12-03"],
    ["2026-12-10", "2026-12-04", "2026-12-10"],
  ];
  for (const [date, start, end] of cases) {
    const week = legacyWeekForDate(date);
    assert.deepEqual({ start: week.start, end: week.end }, { start, end }, date);
  }
});

test("Thursday Nov 5 is not in a Thursday-Wednesday week of Nov 5-11", () => {
  const week = legacyWeekForDate("2026-11-05");
  assert.notEqual(week.start, "2026-11-05");
  assert.equal(week.end, "2026-11-05");
  assert.equal(formatLegacyWeek(week), "Oct 30–Nov 5, 2026");
});
