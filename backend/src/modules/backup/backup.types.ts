import { CookHistoryEntry, Recipe, RecipeNote } from '../recipes/recipes.types';
import { PantryItem } from '../pantry/pantry.types';

export interface BackupListResult {
  /** YYYY-MM-DD, most recent first. */
  dates: string[];
}

export interface BackupRestoreInput {
  confirm?: boolean;
  date?: string;
}

export interface BackupRestoreResult {
  restoredFrom: string;
  recipesRestored: number;
  recipeDraftsRestored: number;
  recipeVariantsRestored: number;
}

/**
 * US-066 (RF115-116) — the file shape returned by export-encrypted and
 * accepted by import-encrypted. Every binary piece travels as a hex string
 * so the whole thing is one plain JSON object the client can write straight
 * to a `.json` file.
 */
export interface EncryptedBackupPayload {
  /** scrypt salt, hex. */
  salt: string;
  /** AES-GCM IV, hex. */
  iv: string;
  /** AES-GCM auth tag, hex. */
  authTag: string;
  /** AES-256-GCM ciphertext, hex. */
  ciphertext: string;
  /** sha256(ciphertext), hex — explicit integrity hash, checked BEFORE any decryption is attempted. */
  sha256: string;
  createdAt: string;
}

/** The plaintext gathered/restored by export-encrypted / import-encrypted — one account's own data only. */
export interface OwnerBackupData {
  recipes: Recipe[];
  pantryItems: PantryItem[];
  cookHistoryEntries: CookHistoryEntry[];
  recipeNotes: RecipeNote[];
}

export interface ImportEncryptedResult {
  imported: {
    recipes: number;
    pantryItems: number;
    cookHistoryEntries: number;
    recipeNotes: number;
  };
}
