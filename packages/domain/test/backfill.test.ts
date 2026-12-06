import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { replaceWeekHoursFromStub, updateShiftHours } from "../src/hoursBackfill.ts";
import { previewMigration } from "../src/migration.ts";
import { commitMigration, MemoryAccountStore } from "../src/store.ts";
import { weeklySummaries } from "../src/totals.ts";

const sampleExport = JSON.parse(
  readFileSync(new URL("../fixtures/sample-shifts.json", import.meta.url), "utf8"),
);

test("sample shifts with zero hours get a placeholder, then a stub replaces that week", () => {
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  assert.equal(preview.shifts.length, 5);
  assert.equal(preview.excluded.length, 0);
  const stubWeek = preview.shifts.filter((shift) => shift.date >= "2026-01-14" && shift.date <= "2026-01-20");
  assert.equal(stubWeek.reduce((sum, shift) => sum + shift.hoursHundredths, 0), 3000);
  assert.equal(stubWeek.every((shift) => shift.hoursSource === "stub" && !shift.hoursEstimated), true);
  const openWeek = preview.shifts.filter((shift) => shift.date >= "2026-01-21");
  assert.equal(openWeek.reduce((sum, shift) => sum + shift.hoursHundredths, 0), 3500);
  assert.equal(openWeek.every((shift) => shift.hoursEstimated), true);
});

test("a different weekly setting changes only weeks that have no stub", () => {
  const preview = previewMigration(sampleExport, { hoursPerPeriodHundredths: 2000, today: "2026-01-23" });
  const openWeek = preview.shifts.filter((shift) => shift.date >= "2026-01-21");
  assert.equal(openWeek.reduce((sum, shift) => sum + shift.hoursHundredths, 0), 2000);
  const stubWeek = preview.shifts.filter((shift) => shift.date <= "2026-01-20");
  assert.equal(stubWeek.reduce((sum, shift) => sum + shift.hoursHundredths, 0), 3000);
});

test("typing hours on one sample shift clears only that estimate", () => {
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  const open = preview.shifts.find((shift) => shift.id === "ex-4");
  const edited = updateShiftHours(open!, 800);
  assert.equal(edited.hoursEstimated, false);
  assert.equal(edited.hoursSource, "entered");
  assert.throws(() => updateShiftHours(edited, 0), /Hours are required/);
  const replaced = replaceWeekHoursFromStub(preview.shifts, "2026-01-21", 2000);
  const week = replaced.filter((shift) => shift.date >= "2026-01-21");
  assert.equal(week.reduce((sum, shift) => sum + shift.hoursHundredths, 0), 2000);
  assert.equal(week.every((shift) => !shift.hoursEstimated), true);
});

test("the open sample week stays an estimate and the short stub week flags under 35", () => {
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  const weeks = weeklySummaries(preview.shifts, [], {
    today: "2026-01-23",
    weekStubs: preview.weekStubs,
  });
  const stubWeek = weeks.find((week) => week.week.start === "2026-01-14");
  const open = weeks.find((week) => week.week.start === "2026-01-21");
  assert.equal(stubWeek?.hoursStanding.hoursHundredths, 3000);
  assert.equal(stubWeek?.hoursStanding.state, "short");
  assert.equal(open?.hoursEstimated, true);
  assert.equal(open?.tipshareSource, "estimate");
  assert.equal(open?.hoursStanding.state, "in-progress");
});

test("sample import commits once", async () => {
  const store = new MemoryAccountStore();
  const preview = previewMigration(sampleExport, { today: "2026-01-23" });
  const saved = await commitMigration(store, "example", preview, "2026-01-23T00:00:00.000Z");
  assert.equal(saved.shifts.length, 5);
  assert.equal(saved.weekStubs.length, 2);
  await assert.rejects(
    () => commitMigration(store, "example", preview, "2026-01-24T00:00:00.000Z"),
    /already applied/,
  );
});
