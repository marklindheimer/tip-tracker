import { DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS } from "./defaults.ts";
import { dollarsToCents, formatCents, formatHours, hoursToHundredths, parseMoney, type Cents } from "./money.ts";
import { createShift, type Shift } from "./models.ts";
import { formatLegacyWeek, legacyWeekForDate } from "./legacyWeeks.ts";
import { formatRange } from "./dates.ts";
import { formatPayWeek, payWeekForDate } from "./weeks.ts";
import { summarizeShifts, type TipTotals } from "./totals.ts";
import type { IsoDate } from "./dates.ts";
import {
  backfillZeroHourPeriods,
  previousPayWeek,
  type HoursBackfillRow,
} from "./hoursBackfill.ts";
import { applyStubHours, SAMPLE_WEEK_STUBS, type WeekStubRecord } from "./weekStubs.ts";

export type LegacyStubSnapshot = {
  netCents: Cents | null;
  tipshareCents: Cents | null;
  healthCents: Cents | null;
  taxesCents: Cents | null;
};

export type MigrationWeek = {
  start: IsoDate;
  end: IsoDate;
  label: string;
  shiftIds: string[];
  cashTipsCents: Cents;
  cardTipsCents: Cents;
  hoursHundredths: number;
  /** Older net: each shift's percent taken from cash + card. */
  legacyNetCents: Cents;
  /** New rules. Present on the after-list only. */
  newTotals: TipTotals | null;
  legacyStub: LegacyStubSnapshot | null;
  legacyStubConflict: boolean;
  /** Shifts in this week whose old record had a stub. The stub is not confirmed. */
  shiftsWithLegacyStub: string[];
  stubCarried: boolean;
};

export type ShiftMove = {
  id: string;
  date: IsoDate;
  fromLabel: string;
  toLabel: string;
  fromStart: IsoDate;
  toStart: IsoDate;
};

export type ParkedLegacyStub = {
  id: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  sourceShiftIds: string[];
  netCents: Cents | null;
  tipshareCents: Cents | null;
  healthCents: Cents | null;
  taxesCents: Cents | null;
  confirmed: false;
};

/** Optional ids to drop while reading an import. Empty in the sample package. */
export const MIGRATION_EXCLUSIONS: readonly { id: string; reason: string }[] = [];

export type ExcludedShift = {
  id: string;
  date: IsoDate;
  cashTipsCents: Cents;
  cardTipsCents: Cents;
  reason: string;
};

export type MigrationFlag = {
  code: "possible_duplicate_day" | "check_legacy_values" | "legacy_stub_parked" | "provisional_current_week";
  message: string;
  shiftIds: string[];
  weekStart?: IsoDate;
};

export type MigrationOptions = {
  /** Placeholder hours for each imported pay period whose hours are all zero. Defaults to the weekly setting. */
  hoursPerPeriodHundredths?: number;
  today?: IsoDate;
};

export type MigrationPreview = {
  shifts: Shift[];
  before: MigrationWeek[];
  after: MigrationWeek[];
  moves: ShiftMove[];
  backfill: HoursBackfillRow[];
  parkedLegacyStubs: ParkedLegacyStub[];
  excluded: ExcludedShift[];
  weekStubs: WeekStubRecord[];
  flags: MigrationFlag[];
};

type ParsedLegacy = {
  shift: Shift;
  stub: LegacyStubSnapshot | null;
};

export function legacyNetCents(shift: Shift): Cents {
  const gross = shift.cashTipsCents + shift.cardTipsCents;
  const percent = shift.legacyTipsharePct ?? 0;
  return gross - Math.round((gross * percent) / 100);
}

export function previewMigration(raw: unknown, options: MigrationOptions = {}): MigrationPreview {
  const parsed = unwrapExport(raw);
  const rows = parsed.map(parseLegacyShift);
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.shift.id)) {
      throw new Error(`Duplicate shift id: ${row.shift.id}`);
    }
    seen.add(row.shift.id);
  }
  const { kept: keptRows, excluded } = applyExclusions(rows);
  const hoursPerPeriod = options.hoursPerPeriodHundredths ?? DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS;
  const before = groupWeeks(keptRows, "legacy");
  const backfill = backfillZeroHourPeriods(keptRows.map((row) => row.shift), hoursPerPeriod);
  const withStubHours = applyStubHours(backfill.shifts, SAMPLE_WEEK_STUBS);
  const byId = new Map(withStubHours.map((shift) => [shift.id, shift]));
  const parkedLegacyStubs = parkLegacyStubs(keptRows);
  const parkedShiftIds = new Set(parkedLegacyStubs.flatMap((stub) => stub.sourceShiftIds));
  const afterRows = keptRows.map((row) => ({
    shift: byId.get(row.shift.id) ?? row.shift,
    stub: parkedShiftIds.has(row.shift.id) ? null : row.stub,
  }));
  const after = groupWeeks(afterRows, "pay");
  const moves = afterRows
    .map((row) => {
      const from = legacyWeekForDate(row.shift.date);
      const to = payWeekForDate(row.shift.date);
      return {
        id: row.shift.id,
        date: row.shift.date,
        fromLabel: formatLegacyWeek(from),
        toLabel: formatPayWeek(to),
        fromStart: from.start,
        toStart: to.start,
      };
    })
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1));
  const flags = [
    ...duplicateDayFlags(withStubHours),
    ...legacyValueFlags(withStubHours),
    ...parkedStubFlags(parkedLegacyStubs),
    ...provisionalWeekFlags(withStubHours, options.today, hoursPerPeriod),
  ];
  return {
    shifts: withStubHours,
    before,
    after,
    moves,
    backfill: backfill.rows,
    parkedLegacyStubs,
    excluded,
    weekStubs: [...SAMPLE_WEEK_STUBS],
    flags,
  };
}

function applyExclusions(rows: ParsedLegacy[]): { kept: ParsedLegacy[]; excluded: ExcludedShift[] } {
  const reasons = new Map(MIGRATION_EXCLUSIONS.map((item) => [item.id, item.reason]));
  const kept: ParsedLegacy[] = [];
  const excluded: ExcludedShift[] = [];
  for (const row of rows) {
    const reason = reasons.get(row.shift.id);
    if (!reason) {
      kept.push(row);
      continue;
    }
    excluded.push({
      id: row.shift.id,
      date: row.shift.date,
      cashTipsCents: row.shift.cashTipsCents,
      cardTipsCents: row.shift.cardTipsCents,
      reason,
    });
  }
  return { kept, excluded };
}

function unwrapExport(raw: unknown): unknown[] {
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.shifts)) return record.shifts;
  }
  throw new Error("Imported shifts must be an array");
}

function parkLegacyStubs(rows: ParsedLegacy[]): ParkedLegacyStub[] {
  const groups = new Map<string, ParsedLegacy[]>();
  for (const row of rows) {
    if (!row.stub) continue;
    const key = JSON.stringify(row.stub);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.values()].map((group) => {
    const earliest = [...group].sort((a, b) => (a.shift.date < b.shift.date ? -1 : 1))[0];
    const period = previousPayWeek(earliest.shift.date);
    const stub = earliest.stub;
    return {
      id: `legacy-stub-${period.start}`,
      periodStart: period.start,
      periodEnd: period.end,
      sourceShiftIds: group.map((row) => row.shift.id).sort(),
      netCents: stub?.netCents ?? null,
      tipshareCents: stub?.tipshareCents ?? null,
      healthCents: stub?.healthCents ?? null,
      taxesCents: stub?.taxesCents ?? null,
      confirmed: false as const,
    };
  });
}

function duplicateDayFlags(shifts: readonly Shift[]): MigrationFlag[] {
  const byDate = new Map<string, Shift[]>();
  for (const shift of shifts) {
    const list = byDate.get(shift.date) ?? [];
    list.push(shift);
    byDate.set(shift.date, list);
  }
  return [...byDate.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([date, group]) => ({
      code: "possible_duplicate_day" as const,
      message: `${group.length} shifts are dated ${date} (card ${group.map((shift) => formatCents(shift.cardTipsCents)).join(" and ")}). Both were kept. One may be a duplicate.`,
      shiftIds: group.map((shift) => shift.id),
      weekStart: payWeekForDate(date).start,
    }));
}

function legacyValueFlags(shifts: readonly Shift[]): MigrationFlag[] {
  const counts = new Map<number, number>();
  for (const shift of shifts) {
    if (shift.legacyTipsharePct == null) continue;
    counts.set(shift.legacyTipsharePct, (counts.get(shift.legacyTipsharePct) ?? 0) + 1);
  }
  let mode: number | null = null;
  let modeCount = 0;
  for (const [percent, count] of counts) {
    if (count > modeCount) {
      mode = percent;
      modeCount = count;
    }
  }
  return shifts
    .filter((shift) => shift.legacyTipsharePct != null && shift.legacyTipsharePct !== mode)
    .map((shift) => ({
      code: "check_legacy_values" as const,
      message: `${shift.date} has ${formatCents(shift.cashTipsCents)} cash and a ${shift.legacyTipsharePct}% legacy tipshare. Left unchanged.`,
      shiftIds: [shift.id],
      weekStart: payWeekForDate(shift.date).start,
    }));
}

function parkedStubFlags(stubs: readonly ParkedLegacyStub[]): MigrationFlag[] {
  return stubs.map((stub) => ({
    code: "legacy_stub_parked" as const,
    message: `A legacy stub (net ${money(stub.netCents)}, tipshare ${money(stub.tipshareCents)}, health ${money(stub.healthCents)}, taxes ${money(stub.taxesCents)}) was stored on later shifts. It is parked on ${formatRange(stub.periodStart, stub.periodEnd)} and is not confirmed.`,
    shiftIds: stub.sourceShiftIds,
    weekStart: stub.periodStart,
  }));
}

function provisionalWeekFlags(
  shifts: readonly Shift[],
  today: IsoDate | undefined,
  hoursPerPeriodHundredths: number,
): MigrationFlag[] {
  if (!today) return [];
  const current = payWeekForDate(today);
  const inWeek = shifts.filter((shift) => payWeekForDate(shift.date).start === current.start && shift.hoursEstimated);
  if (inWeek.length === 0) return [];
  return [{
    code: "provisional_current_week",
    message: `${formatPayWeek(current)} is the current pay week. Its ${formatHours(hoursPerPeriodHundredths)} hour placeholder is provisional, not final.`,
    shiftIds: inWeek.map((shift) => shift.id),
    weekStart: current.start,
  }];
}

function money(cents: Cents | null): string {
  return cents == null ? "blank" : formatCents(cents);
}

function groupWeeks(rows: ParsedLegacy[], basis: "legacy" | "pay"): MigrationWeek[] {
  const groups = new Map<string, ParsedLegacy[]>();
  for (const row of rows) {
    const start = basis === "legacy"
      ? legacyWeekForDate(row.shift.date).start
      : payWeekForDate(row.shift.date).start;
    const list = groups.get(start) ?? [];
    list.push(row);
    groups.set(start, list);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([start, group]) => {
      const sampleDate = group[0].shift.date;
      const range = basis === "legacy" ? legacyWeekForDate(sampleDate) : payWeekForDate(sampleDate);
      const ordered = [...group].sort((a, b) =>
        a.shift.date === b.shift.date
          ? a.shift.id.localeCompare(b.shift.id)
          : a.shift.date < b.shift.date
            ? -1
            : 1,
      );
      const shifts = ordered.map((row) => row.shift);
      let legacyStub: LegacyStubSnapshot | null = null;
      let legacyStubConflict = false;
      const shiftsWithLegacyStub: string[] = [];
      for (const row of ordered) {
        if (!row.stub) continue;
        shiftsWithLegacyStub.push(row.shift.id);
        if (!legacyStub) {
          legacyStub = row.stub;
          continue;
        }
        if (!sameStub(legacyStub, row.stub)) legacyStubConflict = true;
      }
      const label = basis === "legacy"
        ? formatLegacyWeek(legacyWeekForDate(sampleDate))
        : formatPayWeek(payWeekForDate(sampleDate));
      return {
        start: range.start,
        end: range.end,
        label,
        shiftIds: shifts.map((shift) => shift.id),
        cashTipsCents: shifts.reduce((sum, shift) => sum + shift.cashTipsCents, 0),
        cardTipsCents: shifts.reduce((sum, shift) => sum + shift.cardTipsCents, 0),
        hoursHundredths: shifts.reduce((sum, shift) => sum + shift.hoursHundredths, 0),
        legacyNetCents: shifts.reduce((sum, shift) => sum + legacyNetCents(shift), 0),
        newTotals: basis === "pay" ? summarizeShifts(shifts) : null,
        legacyStub,
        legacyStubConflict,
        shiftsWithLegacyStub,
        stubCarried: false,
      };
    });
}

function sameStub(a: LegacyStubSnapshot, b: LegacyStubSnapshot): boolean {
  return (
    a.netCents === b.netCents &&
    a.tipshareCents === b.tipshareCents &&
    a.healthCents === b.healthCents &&
    a.taxesCents === b.taxesCents
  );
}

function parseLegacyShift(value: unknown): ParsedLegacy {
  if (!value || typeof value !== "object") {
    throw new Error("Shift entry must be an object");
  }
  const row = value as Record<string, unknown>;
  const id = row.id == null ? "" : String(row.id);
  const date = typeof row.date === "string" ? row.date : "";
  const shift = createShift({
    id,
    date,
    cashTipsCents: asCents(row.cash),
    cardTipsCents: asCents(row.card),
    hoursHundredths: hoursToHundredths(asNumber(row.hours)),
    note: typeof row.note === "string" ? row.note : "",
    legacyTipsharePct: row.tipsharePct == null || row.tipsharePct === "" ? null : asNumber(row.tipsharePct),
    allowZeroHours: true,
  });
  return { shift, stub: parseLegacyStub(row.stub) };
}

function asNumber(value: unknown): number {
  if (value == null || value === "") return 0;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) throw new Error(`Invalid number: ${String(value)}`);
  return number;
}

function asCents(value: unknown): Cents {
  return dollarsToCents(asNumber(value));
}

function parseLegacyStub(value: unknown): LegacyStubSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const stub = value as Record<string, unknown>;
  const snapshot = {
    netCents: optionalCents(stub.net),
    tipshareCents: optionalCents(stub.tipshare),
    healthCents: optionalCents(stub.health),
    taxesCents: optionalCents(stub.taxes),
  };
  if (
    snapshot.netCents == null &&
    snapshot.tipshareCents == null &&
    snapshot.healthCents == null &&
    snapshot.taxesCents == null
  ) {
    return null;
  }
  return snapshot;
}

function optionalCents(value: unknown): Cents | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return dollarsToCents(value);
  if (typeof value === "string") return parseMoney(value);
  throw new Error("Invalid stub amount");
}
