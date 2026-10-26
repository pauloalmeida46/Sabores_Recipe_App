import { apiGet, apiPost } from './client';

/** Local mirror of app/backend/src/modules/backup/*.types.ts. */
export interface BackupListResult {
  /** YYYY-MM-DD, most recent first. */
  dates: string[];
}

export interface BackupRestoreResult {
  restoredFrom: string;
  recipesRestored: number;
  recipeDraftsRestored: number;
  recipeVariantsRestored: number;
}

export interface EncryptedBackupPayload {
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  sha256: string;
  createdAt: string;
}

export interface ImportEncryptedResult {
  imported: {
    recipes: number;
    pantryItems: number;
    cookHistoryEntries: number;
    recipeNotes: number;
  };
}

export function listBackups(): Promise<BackupListResult> {
  return apiGet<BackupListResult>('/backup/list');
}

/** US-065 — restores the WHOLE recipe catalog from the given date's backup (or the most recent one if omitted). Destructive — confirm in the UI before calling this. */
export function restoreBackup(date?: string): Promise<BackupRestoreResult> {
  return apiPost<BackupRestoreResult>('/backup/restore', { confirm: true, date });
}

/** US-066 — real AES-256-GCM encryption server-side; the response is the whole file payload to save/share. */
export function exportEncryptedBackup(password: string): Promise<EncryptedBackupPayload> {
  return apiPost<EncryptedBackupPayload>('/backup/export-encrypted', { password });
}

/** US-066 — the backend verifies the sha256 integrity hash first, then decrypts; both failure paths come back as a clear `Error` message (see api/client.ts). */
export function importEncryptedBackup(
  password: string,
  file: EncryptedBackupPayload
): Promise<ImportEncryptedResult> {
  return apiPost<ImportEncryptedResult>('/backup/import-encrypted', { password, file });
}
