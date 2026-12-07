import type { LifeOSState } from '../types/lifeos.ts';
import { createInitialSeedData, toLocalDateISO } from './seedData.ts';
import { validateCentraExportPayload } from '../shared/contracts.ts';
import { syncAllowanceSchedule } from '../utils/allowanceSchedule.ts';

export const STORAGE_KEY_V2 = 'centra_state_v2';
export const LEGACY_STORAGE_KEY_V1 = 'centra_state_v1';
export const LEGACY_PHASE1_KEY = 'lifeos_phase1_state_v1';
export const PRE_V2_RAW_BACKUP_KEY = 'centra_pre_v2_backup_v1';
export const ROLLBACK_STORAGE_KEY = 'centra_rollback_snapshot_v1';

/**
 * Repository abstraction for localStorage persistence and safe v1 -> v2 migration.
 */
export interface LifeOSRepository {
  loadState(): LifeOSState;
  saveState(state: LifeOSState): void;
  resetState(): LifeOSState;
  saveRollbackSnapshot(state: LifeOSState): void;
  hasRollbackSnapshot(): boolean;
  restoreRollbackSnapshot(): LifeOSState | null;
  hasPreV2Backup(): boolean;
  getPreV2RawBackup(): string | null;
  getMigrationNotice(): string | null;
}

class LocalStorageRepository implements LifeOSRepository {
  private migrationNotice: string | null = null;

  private preservePreV2RawBackup(raw: string): void {
    try {
      if (!window.localStorage.getItem(PRE_V2_RAW_BACKUP_KEY)) {
        window.localStorage.setItem(PRE_V2_RAW_BACKUP_KEY, raw);
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  loadState(): LifeOSState {
    this.migrationNotice = null;
    const today = toLocalDateISO(new Date());
    const seed = createInitialSeedData();

    try {
      const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) {
        const parsed = JSON.parse(rawV2) as unknown;
        const report = validateCentraExportPayload(parsed, seed.preferences);
        if (report.valid && report.normalizedState) {
          const synced = syncAllowanceSchedule(
            report.normalizedState.allowanceSources,
            report.normalizedState.allowanceRecords,
            today
          );
          const nextState: LifeOSState =
            synced.addedCount > 0
              ? { ...report.normalizedState, allowanceRecords: synced.records }
              : report.normalizedState;
          if (synced.addedCount > 0) {
            this.saveState(nextState);
          }
          return nextState;
        }
        this.migrationNotice =
          report.errors[0] || 'Stored v2 data failed validation; loaded fallback workspace.';
        return seed;
      }

      const rawV1 =
        window.localStorage.getItem(LEGACY_STORAGE_KEY_V1) ??
        window.localStorage.getItem(LEGACY_PHASE1_KEY);

      if (!rawV1) {
        this.saveState(seed);
        return seed;
      }

      // Preserve untouched raw v1 snapshot BEFORE any normalization attempt
      this.preservePreV2RawBackup(rawV1);

      const parsedV1 = JSON.parse(rawV1) as unknown;
      const report = validateCentraExportPayload(parsedV1, seed.preferences);

      if (!report.valid || !report.normalizedState) {
        // Reject ambiguous legacy values without silent rounding or overwriting raw v1 keys
        this.migrationNotice = `Legacy workspace backup preserved untouched (${PRE_V2_RAW_BACKUP_KEY}). Automatic v2 conversion paused: ${report.errors[0] ?? 'Validation failed.'}`;
        return seed;
      }

      const synced = syncAllowanceSchedule(
        report.normalizedState.allowanceSources,
        report.normalizedState.allowanceRecords,
        today
      );
      const migrated: LifeOSState = {
        ...report.normalizedState,
        allowanceRecords: synced.records,
      };
      this.saveState(migrated);
      return migrated;
    } catch {
      return seed;
    }
  }

  saveState(state: LifeOSState): void {
    try {
      window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  resetState(): LifeOSState {
    const seed = createInitialSeedData();
    this.saveState(seed);
    return seed;
  }

  saveRollbackSnapshot(state: LifeOSState): void {
    try {
      window.localStorage.setItem(ROLLBACK_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  hasRollbackSnapshot(): boolean {
    try {
      return Boolean(window.localStorage.getItem(ROLLBACK_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  restoreRollbackSnapshot(): LifeOSState | null {
    try {
      const raw = window.localStorage.getItem(ROLLBACK_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      const seed = createInitialSeedData();
      const report = validateCentraExportPayload(parsed, seed.preferences);
      if (!report.valid || !report.normalizedState) {
        return null;
      }
      this.saveState(report.normalizedState);
      window.localStorage.removeItem(ROLLBACK_STORAGE_KEY);
      return report.normalizedState;
    } catch {
      return null;
    }
  }

  hasPreV2Backup(): boolean {
    try {
      return Boolean(window.localStorage.getItem(PRE_V2_RAW_BACKUP_KEY));
    } catch {
      return false;
    }
  }

  getPreV2RawBackup(): string | null {
    try {
      return window.localStorage.getItem(PRE_V2_RAW_BACKUP_KEY);
    } catch {
      return null;
    }
  }

  getMigrationNotice(): string | null {
    return this.migrationNotice;
  }
}

export const lifeOSRepository: LifeOSRepository = new LocalStorageRepository();
