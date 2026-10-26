/**
 * US-065 (RF113) — "backup automático diário" of the recipe catalog.
 *
 * Honesty note: "automatic daily" here means this long-running Node process
 * checks, once per calendar day, whether today's backup file already exists
 * and writes one if not. There is no OS-level cron job or deployment
 * scheduler — this project has neither — so a backup only actually gets
 * written when the server happens to be running (or just started) on/after
 * that calendar day AND something invokes `maybeRunDailyBackup`. It's called
 * once at boot (see db/store.ts's constructor) AND opportunistically from
 * app.ts's existing autosave middleware on every mutating request, so a
 * long-running dev server that crosses midnight still gets a fresh backup on
 * its first mutating request of the new day, not just at the next restart.
 *
 * Deliberately a plain module of functions (not a repository) that takes the
 * store's recipe-related Maps as plain arguments instead of importing
 * `store` from `./store` — `store.ts` is the one that calls this module (at
 * construction time), so importing `store` back here would be a circular
 * import.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Recipe, RecipeDraft, RecipeVariant } from '../modules/recipes/recipes.types';

const BACKUPS_DIR = path.join(__dirname, '..', '..', 'data', 'backups');

export interface RecipeBackupDump {
  recipes: Array<[string, Recipe]>;
  recipeDrafts: Array<[string, RecipeDraft]>;
  recipeVariants: Array<[string, RecipeVariant]>;
}

interface RecipeStoreMaps {
  recipes: Map<string, Recipe>;
  recipeDrafts: Map<string, RecipeDraft>;
  recipeVariants: Map<string, RecipeVariant>;
}

function todayDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

function backupFilePath(dateKey: string): string {
  return path.join(BACKUPS_DIR, `backup-${dateKey}.json`);
}

/** Writes today's backup file if it doesn't already exist. Safe to call often — it's a no-op once today's file is there. */
export function maybeRunDailyBackup(maps: RecipeStoreMaps): void {
  const dateKey = todayDateKey();
  const filePath = backupFilePath(dateKey);
  if (fs.existsSync(filePath)) return;

  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const dump: RecipeBackupDump = {
    recipes: Array.from(maps.recipes.entries()),
    recipeDrafts: Array.from(maps.recipeDrafts.entries()),
    recipeVariants: Array.from(maps.recipeVariants.entries()),
  };
  fs.writeFileSync(filePath, JSON.stringify(dump, null, 2), 'utf-8');
  // eslint-disable-next-line no-console
  console.log(`[backup] backup diário criado: data/backups/backup-${dateKey}.json`);
}

/** Available backup dates (YYYY-MM-DD), most recent first. */
export function listBackupDates(): string[] {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((name) => /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .map((name) => name.slice('backup-'.length, -'.json'.length))
    .sort()
    .reverse();
}

export function latestBackupDate(): string | undefined {
  return listBackupDates()[0];
}

export function readBackup(dateKey: string): RecipeBackupDump | undefined {
  const filePath = backupFilePath(dateKey);
  if (!fs.existsSync(filePath)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as RecipeBackupDump;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[backup] Falha ao ler backup-${dateKey}.json:`, err);
    return undefined;
  }
}
