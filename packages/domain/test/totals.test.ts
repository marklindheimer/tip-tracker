import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { civilToday } from "../src/dates.ts";
import { describeHoursStanding } from "../src/hours.ts";
import { formatCents, formatHours, parseMoney } from "../src/money.ts";
import { createShift } from "../src/models.ts";
import {
  DEFAULT_TIPSHARE_CONFIG,
  describeTipshare,
  formatRatePercent,
  matchStubTipshare,
  quoteForShift,
  tipshareCents,
} from "../src/tipshare.ts";
import { healthcareForWeek } from "../src/healthcare.ts";
import { monthlySummary, summarizeShifts, weeklySummaries, ytdSummary } from "../src/totals.ts";
import { sampleStub, shift } from "./fixtures.ts";

test("money parses the sample stub lines and formats them back", () => {
  assert.equal(parseMoney("$1,000.00"), 100000);
  assert.equal(parseMoney("-$10.00"), -1000);
  assert.equal(parseMoney("($100.00)"), -10000);
  assert.equal(formatCents(100000), "$1,000.00");
  assert.equal(formatCents(-1000), "-$10.00");
  assert.equal(formatHours(4000), "40.00");
});

test("tipshare is 13.5% of card plus transfer, and cash is left out", () => {
  const logged = shift({
    id: "a",
    date: "2026-11-05",
    cashTipsCents: 4000,
    cardTipsCents: 10000,
    transferTipCents: 2000,
    hoursHundredths: 500,
    legacyTipsharePct: 5,
  });
  const quote = quoteForShift(logged);
  assert.equal(quote.source, "formula");
  assert.equal(quote.amountCents, 1620);
  assert.equal(formatRatePercent(quote.rate), "13.5%");
  assert.equal(describeTipshare(), "13.5% of card + transfer tips");
  assert.equal(tipshareCents({ cashTipsCents: 4000, cardTipsCents: 0, transferTipCents: 0 }), 0);
  const totals = summarizeShifts([logged]);
  assert.equal(totals.grossTipsCents, 14000);
  assert.equal(totals.tipshareCents, 1620);
  assert.equal(totals.netTipsCents, 12380);
  assert.equal(totals.tipsPerHourCents, 2800);
  assert.equal(totals.netTipsPerHourCents, 2476);
});

test("zero hours does not invent a tips-per-hour figure", () => {
  const totals = summarizeShifts([shift({ id: "a", date: "2026-11-05", cardTipsCents: 5000 })]);
  assert.equal(totals.tipsPerHourCents, null);
  assert.equal(totals.netTipsPerHourCents, null);
});

test("a sample stub tipshare can differ from the 13.5% estimate", () => {
  const match = matchStubTipshare(sampleStub());
  assert.equal(match.calculatedCents, 13770);
  assert.equal(match.stubTipshareCents, 10000);
  assert.equal(match.differenceCents, 3770);
  assert.equal(formatCents(match.calculatedCents), "$137.70");
  assert.equal(formatCents(match.stubTipshareCents), "$100.00");
  assert.equal(formatCents(match.differenceCents), "$37.70");
});

test("a confirmed stub does not replace the formula", () => {
  const logged = shift({
    id: "a",
    date: "2026-11-06",
    cardTipsCents: 10000,
    hoursHundredths: 400,
  });
  assert.equal(quoteForShift(logged).amountCents, 1350);
  const totals = summarizeShifts([logged]);
  assert.equal(totals.tipshareCents, 1350);
});

test("one config changes shift tipshare and the stub gap together", () => {
  const cardOnly = { ...DEFAULT_TIPSHARE_CONFIG, applyToTransfer: false };
  const logged = shift({
    id: "a",
    date: "2026-11-05",
    cardTipsCents: 10000,
    transferTipCents: 500,
    hoursHundredths: 400,
  });
  assert.equal(quoteForShift(logged, cardOnly).amountCents, 1350);
  assert.equal(quoteForShift(logged).amountCents, 1418);
  const match = matchStubTipshare(sampleStub(), cardOnly);
  assert.equal(match.calculatedCents, 13500);
  assert.notEqual(match.differenceCents, matchStubTipshare(sampleStub()).differenceCents);
});

test("weekly healthcare starts at $100.00 and updates only from the newer stub forward", () => {
  assert.equal(healthcareForWeek("2026-01-14", []), 10000);
  const same = sampleStub();
  assert.equal(healthcareForWeek("2026-01-14", [same]), 10000);
  assert.equal(healthcareForWeek("2026-01-21", [same]), 10000);
  const raised = sampleStub({
    id: "later",
    periodStart: "2026-01-21",
    periodEnd: "2026-01-27",
    healthInsuranceCents: 15000,
  });
  assert.equal(healthcareForWeek("2026-01-14", [same, raised]), 10000);
  assert.equal(healthcareForWeek("2026-01-21", [same, raised]), 15000);
  assert.equal(healthcareForWeek("2026-01-28", [same, raised]), 15000);
  assert.equal(healthcareForWeek("2026-01-28", [raised, { ...raised, confirmed: false, id: "draft" }]), 15000);
});

test("weeks list the stub week, the deposit, and the healthcare figure", () => {
  const [week] = weeklySummaries(
    [
      shift({ id: "thu", date: "2026-11-05", cardTipsCents: 10000, hoursHundredths: 400 }),
      shift({ id: "wed", date: "2026-11-11", cardTipsCents: 2000, hoursHundredths: 200 }),
    ],
    [],
  );
  assert.equal(week.label, "Nov 11–17, 2026");
  assert.equal(week.depositLabel, "Paid Thu, Nov 19, 2026, ~5:30 PM CT");
  assert.equal(week.healthcareCents, 10000);
  assert.equal(week.tipshareSource, "estimate");
  assert.equal(week.tipshareDescription, "13.5% of card + transfer tips");
  assert.equal(week.totals.tipshareCents, 270);
  const all = weeklySummaries(
    [shift({ id: "thu", date: "2026-11-05", cardTipsCents: 10000, hoursHundredths: 400 })],
    [sampleStub()],
  );
  assert.equal(all[0].label, "Nov 4–10, 2026");
  assert.equal(all[0].depositLabel, "Paid Thu, Nov 12, 2026, ~5:30 PM CT");
  assert.equal(all[0].tipshareLabel, "estimate");
  assert.equal(all[0].tipshareDescription, "13.5% of card + transfer tips");
  assert.equal(all[0].totals.tipshareCents, 1350);
  assert.equal(all[0].healthcareCents, 10000);
});

test("finished weeks under the hours target are flagged, and the target is a setting", () => {
  const shifts = [
    shift({ id: "short", date: "2026-11-05", hoursHundredths: 1000 }),
    shift({ id: "met", date: "2026-11-12", hoursHundredths: 3600 }),
  ];
  const weeks = weeklySummaries(shifts, [], { today: "2026-11-18" });
  const early = weeks.find((week) => week.week.start === "2026-11-04");
  const later = weeks.find((week) => week.week.start === "2026-11-11");
  assert.equal(early?.hoursStanding.state, "short");
  assert.equal(early?.hoursStanding.shortfallHundredths, 2500);
  assert.equal(describeHoursStanding(early!.hoursStanding), "10.00 this week, 25.00 under the 35.00 target");
  assert.equal(later?.hoursStanding.state, "met");
  assert.equal(later?.hoursStanding.shortfallHundredths, 0);

  const lowered = weeklySummaries(shifts, [], { today: "2026-11-18", hoursTargetHundredths: 1000 });
  assert.equal(lowered.find((week) => week.week.start === "2026-11-04")?.hoursStanding.state, "met");
});

test("the current week shows hours so far and is not flagged while it is open", () => {
  const weeks = weeklySummaries(
    [shift({ id: "fri", date: "2026-11-06", hoursHundredths: 1000 })],
    [],
    { today: "2026-11-06" },
  );
  const current = weeks.find((week) => week.week.start === "2026-11-04");
  assert.equal(current?.hoursStanding.state, "in-progress");
  assert.equal(current?.hoursStanding.hoursHundredths, 1000);
  assert.equal(current?.hoursStanding.shortfallHundredths, 2500);
  assert.equal(describeHoursStanding(current!.hoursStanding), "10.00 so far, 25.00 to reach 35.00");

  const empty = weeklySummaries([], [], { today: "2026-11-06" });
  assert.equal(empty[0].week.start, "2026-11-04");
  assert.equal(empty[0].hoursStanding.hoursHundredths, 0);
  assert.equal(empty[0].hoursStanding.state, "in-progress");
});

test("hours are required on a new shift, and Chicago's calendar date does not follow UTC", () => {
  assert.throws(
    () => createShift({ id: "a", date: "2026-11-05", cashTipsCents: 0, cardTipsCents: 0, hoursHundredths: 0 }),
    /Hours are required/,
  );
  const saved = createShift({
    id: "a",
    date: "2026-11-05",
    cashTipsCents: 0,
    cardTipsCents: 1000,
    hoursHundredths: 25,
  });
  assert.equal(saved.hoursHundredths, 25);
  assert.equal(civilToday("America/Chicago", new Date("2026-11-13T05:00:00.000Z")), "2026-11-12");
  assert.equal(civilToday("America/Chicago", new Date("2026-11-13T06:30:00.000Z")), "2026-11-13");
});

test("month follows the shift date and YTD follows the calendar year", () => {
  const shifts = [
    shift({ id: "nov", date: "2026-11-30", cardTipsCents: 1000, hoursHundredths: 100 }),
    shift({ id: "dec", date: "2026-12-01", cardTipsCents: 2000, hoursHundredths: 100 }),
    shift({ id: "next", date: "2027-01-06", cardTipsCents: 3000, hoursHundredths: 100 }),
  ];
  assert.equal(monthlySummary(shifts, [], 2026, 11).cardTipsCents, 1000);
  assert.equal(monthlySummary(shifts, [], 2026, 12).cardTipsCents, 2000);
  assert.equal(ytdSummary(shifts, [], 2026).cardTipsCents, 3000);
  assert.equal(ytdSummary(shifts, [], 2027).cardTipsCents, 3000);
  assert.equal(ytdSummary(shifts, [], 2027).shiftCount, 1);
});

test("createShift rejects a missing id and negative tips", () => {
  assert.throws(() => createShift({ id: " ", date: "2026-11-05", cashTipsCents: 0, cardTipsCents: 0, hoursHundredths: 0 }), /id/);
  assert.throws(
    () => createShift({ id: "a", date: "2026-11-05", cashTipsCents: -1, cardTipsCents: 0, hoursHundredths: 0 }),
    /negative/,
  );
});

test("domain sources stay free of UI and storage imports", () => {
  const files = readdirSync(new URL("../src/", import.meta.url));
  const banned = /from\s+["'](?:react|react-dom|react-native|node:|fs|localStorage)/;
  for (const file of files) {
    if (!file.endsWith(".ts")) continue;
    const text = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.equal(banned.test(text), false, file);
  }
});
