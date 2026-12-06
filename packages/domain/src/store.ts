import { DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS } from "./defaults.ts";
import type { PayStub, Shift } from "./models.ts";
import type { MigrationPreview, ParkedLegacyStub } from "./migration.ts";
import type { WeekStubRecord } from "./weekStubs.ts";
import { coerceTipshareConfig, type TipshareConfig } from "./tipshare.ts";

export type AccountSnapshot = {
  userId: string;
  shifts: Shift[];
  stubs: PayStub[];
  migrationAppliedAt: string | null;
  parkedLegacyStubs: ParkedLegacyStub[];
  weekStubs: WeekStubRecord[];
  /** Setting. Default 35.00 hours. The week view reads this; it does not hard-code 35. */
  weeklyHoursTargetHundredths: number;
  /** Setting. The same object passed into `tipshareCents`. */
  tipshare: TipshareConfig;
};

export function emptySnapshot(userId: string): AccountSnapshot {
  return {
    userId,
    shifts: [],
    stubs: [],
    migrationAppliedAt: null,
    parkedLegacyStubs: [],
    weekStubs: [],
    weeklyHoursTargetHundredths: DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS,
    tipshare: coerceTipshareConfig(undefined),
  };
}

export interface AccountStore {
  load(userId: string): Promise<AccountSnapshot>;
  save(snapshot: AccountSnapshot): Promise<void>;
}

export class MemoryAccountStore implements AccountStore {
  private readonly rows = new Map<string, AccountSnapshot>();

  async load(userId: string): Promise<AccountSnapshot> {
    const found = this.rows.get(userId);
    return structuredClone(found ?? emptySnapshot(userId));
  }

  async save(snapshot: AccountSnapshot): Promise<void> {
    this.rows.set(snapshot.userId, structuredClone(snapshot));
  }
}

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export class MemoryKeyValue implements KeyValueStore {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

export function accountStorageKey(userId: string): string {
  return `tipTracker.data.v1.${userId}`;
}

export class KeyValueAccountStore implements AccountStore {
  private readonly kv: KeyValueStore;

  constructor(kv: KeyValueStore) {
    this.kv = kv;
  }

  async load(userId: string): Promise<AccountSnapshot> {
    const raw = this.kv.getItem(accountStorageKey(userId));
    if (!raw) return emptySnapshot(userId);
    const snapshot = importBackup(raw);
    if (snapshot.userId !== userId) {
      throw new Error("Snapshot user does not match");
    }
    return snapshot;
  }

  async save(snapshot: AccountSnapshot): Promise<void> {
    this.kv.setItem(accountStorageKey(snapshot.userId), exportBackup(snapshot));
  }
}

export function exportBackup(snapshot: AccountSnapshot): string {
  return JSON.stringify(snapshot);
}

export function importBackup(json: string): AccountSnapshot {
  const value = JSON.parse(json) as Partial<AccountSnapshot>;
  if (!value || typeof value.userId !== "string" || !Array.isArray(value.shifts) || !Array.isArray(value.stubs)) {
    throw new Error("Backup is not an account snapshot");
  }
  const target = value.weeklyHoursTargetHundredths;
  return {
    userId: value.userId,
    stubs: value.stubs,
    migrationAppliedAt: value.migrationAppliedAt ?? null,
    parkedLegacyStubs: Array.isArray(value.parkedLegacyStubs) ? value.parkedLegacyStubs : [],
    weekStubs: Array.isArray(value.weekStubs) ? value.weekStubs : [],
    shifts: value.shifts.map((shift) => ({
      ...shift,
      transferTipCents: shift.transferTipCents ?? 0,
      hoursEstimated: shift.hoursEstimated === true,
      hoursSource: shift.hoursSource ?? (shift.hoursEstimated ? "estimated" : "entered"),
    })),
    weeklyHoursTargetHundredths:
      Number.isInteger(target) && (target as number) >= 0
        ? (target as number)
        : DEFAULT_WEEKLY_HOURS_TARGET_HUNDREDTHS,
    tipshare: coerceTipshareConfig(value.tipshare),
  };
}

/** Writes the approved preview once. A second call throws. */
export function applyMigration(
  snapshot: AccountSnapshot,
  preview: MigrationPreview,
  appliedAt: string,
): AccountSnapshot {
  if (snapshot.migrationAppliedAt) {
    throw new Error("Migration already applied");
  }
  const existing = new Set(snapshot.shifts.map((shift) => shift.id));
  for (const shift of preview.shifts) {
    if (existing.has(shift.id)) {
      throw new Error(`Shift ${shift.id} is already in the account`);
    }
  }
  return {
    ...snapshot,
    shifts: [...snapshot.shifts, ...preview.shifts.map((shift) => ({ ...shift }))],
    parkedLegacyStubs: [...snapshot.parkedLegacyStubs, ...preview.parkedLegacyStubs],
    weekStubs: [...snapshot.weekStubs, ...preview.weekStubs.filter((stub) =>
      snapshot.weekStubs.every((existing) => existing.periodStart !== stub.periodStart),
    )],
    migrationAppliedAt: appliedAt,
  };
}

export async function commitMigration(
  store: AccountStore,
  userId: string,
  preview: MigrationPreview,
  appliedAt: string,
): Promise<AccountSnapshot> {
  const current = await store.load(userId);
  const next = applyMigration(current, preview, appliedAt);
  await store.save(next);
  return next;
}
