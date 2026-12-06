import assert from "node:assert/strict";
import test from "node:test";
import { previewMigration } from "../src/migration.ts";
import {
  commitMigration,
  exportBackup,
  importBackup,
  KeyValueAccountStore,
  MemoryAccountStore,
  MemoryKeyValue,
} from "../src/store.ts";

const legacyExport = [
  {
    id: "nov5",
    date: "2026-11-05",
    cash: 10,
    card: 20,
    tipsharePct: 5,
    hours: 4,
    note: "patio",
  },
  {
    id: "nov6",
    date: "2026-11-06",
    cash: 1,
    card: 2,
    tipsharePct: 5,
    hours: 3,
    stub: { net: "100.00", tipshare: "12.00", health: "100.00", taxes: "40.00" },
  },
  {
    id: "nov11",
    date: "2026-11-11",
    cash: 0,
    card: 30,
    tipsharePct: 5,
    hours: 5,
    stub: { net: "100.00", tipshare: "12.00", health: "100.00", taxes: "40.00" },
  },
];

test("each shift keeps its id and date and moves into its own Wednesday-Tuesday week", () => {
  const preview = previewMigration(legacyExport);
  const byId = Object.fromEntries(preview.shifts.map((shift) => [shift.id, shift]));
  assert.equal(byId.nov5.date, "2026-11-05");
  assert.equal(byId.nov5.note, "patio");
  assert.equal(byId.nov5.cashTipsCents, 1000);
  assert.equal(byId.nov5.cardTipsCents, 2000);
  assert.equal(byId.nov5.legacyTipsharePct, 5);
  assert.equal(byId.nov5.hoursHundredths, 400);

  const nov5 = preview.moves.find((move) => move.id === "nov5");
  const nov11 = preview.moves.find((move) => move.id === "nov11");
  const nov6 = preview.moves.find((move) => move.id === "nov6");
  assert.equal(nov5?.fromLabel, "Oct 30–Nov 5, 2026");
  assert.equal(nov5?.toLabel, "Nov 4–10, 2026");
  assert.equal(nov11?.fromLabel, "Nov 6–12, 2026");
  assert.equal(nov11?.toLabel, "Nov 11–17, 2026");
  assert.equal(nov6?.fromLabel, "Nov 6–12, 2026");
  assert.equal(nov6?.toLabel, "Nov 4–10, 2026");

  const before = Object.fromEntries(preview.before.map((week) => [week.start, week]));
  assert.deepEqual(before["2026-10-30"].shiftIds, ["nov5"]);
  assert.deepEqual(before["2026-11-06"].shiftIds, ["nov6", "nov11"]);
  assert.equal(before["2026-11-06"].legacyStub?.healthCents, 10000);
  assert.equal(before["2026-10-30"].legacyStub, null);
  assert.equal(before["2026-11-06"].stubCarried, false);

  const after = Object.fromEntries(preview.after.map((week) => [week.start, week]));
  assert.deepEqual(after["2026-11-04"].shiftIds, ["nov5", "nov6"]);
  assert.deepEqual(after["2026-11-11"].shiftIds, ["nov11"]);
  assert.equal(after["2026-11-04"].stubCarried, false);
  assert.equal(after["2026-11-04"].legacyStub, null);
  assert.deepEqual(after["2026-11-04"].shiftsWithLegacyStub, []);
  assert.deepEqual(after["2026-11-11"].shiftsWithLegacyStub, []);
  assert.equal(preview.parkedLegacyStubs[0]?.periodStart, "2026-10-28");
  assert.equal(preview.parkedLegacyStubs[0]?.netCents, 10000);
  assert.equal(preview.backfill.length, 0);
  assert.equal(after["2026-11-04"].newTotals?.cardTipsCents, 2200);
  assert.equal(after["2026-11-04"].newTotals?.tipshareCents, 270 + 27);
  assert.equal(after["2026-11-04"].newTotals?.cashTipsCents, 1100);
  assert.equal(before["2026-10-30"].legacyNetCents, 3000 - 150);
});

test("a legacy stub stays on the before-list and is not confirmed into the new week", () => {
  const preview = previewMigration(JSON.stringify(legacyExport));
  for (const week of preview.after) {
    assert.equal(week.stubCarried, false);
    assert.equal(week.newTotals === null, false);
  }
});

test("duplicate ids are rejected", () => {
  assert.throws(() => previewMigration([legacyExport[0], { ...legacyExport[0] }]), /Duplicate shift id/);
});

test("migration commits once for that user and stays invisible to the other user", async () => {
  const store = new MemoryAccountStore();
  const preview = previewMigration(legacyExport);
  const saved = await commitMigration(store, "example", preview, "2026-01-01T00:00:00.000Z");
  assert.equal(saved.migrationAppliedAt, "2026-01-01T00:00:00.000Z");
  assert.deepEqual(
    saved.shifts.map((shift) => shift.id),
    ["nov5", "nov6", "nov11"],
  );
  await assert.rejects(() => commitMigration(store, "example", preview, "2026-01-02T00:00:00.000Z"), /already applied/);
  const other = await store.load("other");
  assert.equal(other.shifts.length, 0);
  assert.equal(other.migrationAppliedAt, null);
});

test("a key-value backup round-trips one account and does not leak into another key", async () => {
  const kv = new MemoryKeyValue();
  const store = new KeyValueAccountStore(kv);
  const preview = previewMigration(legacyExport);
  await commitMigration(store, "example", preview, "2026-01-01T00:00:00.000Z");
  const loaded = await store.load("example");
  const copy = importBackup(exportBackup(loaded));
  assert.equal(copy.userId, "example");
  assert.equal(copy.shifts.length, 3);
  const other = await store.load("other");
  assert.equal(other.shifts.length, 0);
  assert.equal(kv.getItem("tipTracker.data.v1.other"), null);
  assert.equal(kv.getItem("tipTracker.data.v1.example")?.includes("nov5"), true);
});
