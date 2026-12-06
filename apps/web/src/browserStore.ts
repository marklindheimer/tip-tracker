import {
  accountStorageKey,
  civilToday,
  commitMigration,
  KeyValueAccountStore,
  previewMigration,
  type AccountSnapshot,
  type KeyValueStore,
} from "@tip-tracker/domain";
import sampleExport from "../../../packages/domain/fixtures/sample-shifts.json";

export const PREVIEW_USER = "preview";

/** Browser storage for this app. Sample data only. */
export const PREVIEW_STORAGE_KEY = accountStorageKey(PREVIEW_USER);

const browserKv: KeyValueStore = {
  getItem(key) {
    return localStorage.getItem(key);
  },
  setItem(key, value) {
    localStorage.setItem(key, value);
  },
  removeItem(key) {
    localStorage.removeItem(key);
  },
};

export const accountStore = new KeyValueAccountStore(browserKv);

export async function loadPreview(): Promise<AccountSnapshot> {
  const existing = await accountStore.load(PREVIEW_USER);
  if (existing.migrationAppliedAt || existing.shifts.length > 0) return existing;
  const seeded = previewMigration(sampleExport, {
    today: civilToday("America/Chicago"),
    hoursPerPeriodHundredths: existing.weeklyHoursTargetHundredths,
  });
  try {
    return await commitMigration(accountStore, PREVIEW_USER, seeded, new Date().toISOString());
  } catch {
    return accountStore.load(PREVIEW_USER);
  }
}

export async function savePreview(snapshot: AccountSnapshot): Promise<void> {
  await accountStore.save(snapshot);
}
