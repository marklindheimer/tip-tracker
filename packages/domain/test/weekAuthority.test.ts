import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { previewMigration } from "../src/migration.ts";
import { monthRollup, overallTotals } from "../src/weekStubs.ts";
import { weeklySummaries } from "../src/totals.ts";

const sampleExport = JSON.parse(
  readFileSync(new URL("../fixtures/sample-shifts.json", import.meta.url), "utf8"),
);

test("sample stub weeks override card tips and tipshare without rewriting shifts", () => {
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  const weeks = weeklySummaries(preview.shifts, [], {
    today: "2026-01-23",
    weekStubs: preview.weekStubs,
  });
  const only = weeks.find((week) => week.week.start === "2026-01-07");
  const mixed = weeks.find((week) => week.week.start === "2026-01-14");
  const open = weeks.find((week) => week.week.start === "2026-01-21");

  assert.equal(only?.shifts.length, 0);
  assert.equal(only?.hoursSourceLabel, "from pay stub, no shifts logged");
  assert.equal(only?.cardTipsCents, 100000);
  assert.equal(only?.tipshareCents, 10000);
  assert.equal(only?.tipshareSource, "stub");
  assert.equal(only?.tipshareEstimateCents, 13500);
  assert.equal(only?.hoursStanding.hoursHundredths, 4000);

  assert.equal(mixed?.shifts.reduce((sum, shift) => sum + shift.cardTipsCents, 0), 120000);
  assert.equal(mixed?.enteredCardTipsCents, 120000);
  assert.equal(mixed?.cardTipsCents, 100000);
  assert.equal(mixed?.cardDifferenceCents, 20000);
  assert.equal(mixed?.tipshareCents, 10000);
  assert.equal(mixed?.tipshareEstimateCents, 13500);
  assert.equal(mixed?.hoursSourceLabel, "from pay stub");
  assert.equal(mixed?.shifts.every((shift) => shift.note === "" || shift.note === "Example Server"), true);

  assert.equal(open?.cardSource, "entered");
  assert.equal(open?.cardTipsCents, 40000);
  assert.equal(open?.tipshareSource, "estimate");
  assert.equal(open?.tipshareCents, 5400);

  const totals = overallTotals(preview.shifts, preview.weekStubs);
  assert.equal(totals.cardTipsCents, 240000);
  assert.equal(totals.tipshareCents, 25400);
  assert.equal(totals.hoursHundredths, 10500);
  assert.equal(totals.cashTipsCents, 2000);
});

test("January includes the stub-only week and lists weeks with no data", () => {
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  const january = monthRollup(2026, 1, preview.shifts, preview.weekStubs, undefined, "2026-01-23");
  assert.equal(january.cardTipsCents, 240000);
  assert.equal(january.hoursHundredths, 10500);
  assert.equal(january.gaps.some((gap) => gap.week.start === "2025-12-31"), true);
  assert.equal(january.gaps.some((gap) => gap.week.start === "2026-01-21"), true);
  assert.match(january.gaps.find((gap) => gap.week.start === "2026-01-21")?.reason ?? "", /Waiting for stub|no stub yet/);
});
