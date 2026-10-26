/**
 * US-065/US-066 (RF113-116) — cloud-style recipe backup/restore and
 * password-protected encrypted export/import.
 *
 * US-066 is REAL cryptography (Node's built-in `crypto` module), not a mock:
 * AES-256-GCM with a per-export random salt/IV and a scrypt-derived key, plus
 * an EXPLICIT sha256 hash of the ciphertext checked BEFORE any decryption is
 * attempted — on top of (not instead of) GCM's own built-in auth-tag check,
 * because the AC specifically asks for hash-based integrity verification as
 * its own visible step.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { AppError } from '../../utils/AppError';
import { backupRepository } from './backup.repository';
import {
  BackupListResult,
  BackupRestoreInput,
  BackupRestoreResult,
  EncryptedBackupPayload,
  ImportEncryptedResult,
  OwnerBackupData,
} from './backup.types';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // AES-256
const IV_LENGTH = 12; // recommended length for GCM
const SALT_LENGTH = 16;
const MIN_PASSWORD_LENGTH = 8;

function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, KEY_LENGTH);
}

export const backupService = {
  listBackups(): BackupListResult {
    return { dates: backupRepository.listAvailableDates() };
  },

  restore(input: BackupRestoreInput): BackupRestoreResult {
    // Destructive action — require explicit confirmation, same spirit as the
    // frontend's own confirmation Alert (belt-and-suspenders: the API never
    // trusts the UI alone).
    if (input.confirm !== true) {
      throw AppError.badRequest(
        'Confirme a restauração enviando { "confirm": true } — essa ação substitui as receitas atuais pelas do backup escolhido.'
      );
    }
    const dateKey = input.date ?? backupRepository.latestDate();
    if (!dateKey) {
      throw AppError.notFound('Nenhum backup disponível para restaurar.');
    }
    const dump = backupRepository.readDump(dateKey);
    if (!dump) {
      throw AppError.notFound(`Backup de ${dateKey} não encontrado.`);
    }
    const counts = backupRepository.restoreFromDump(dump);
    return {
      restoredFrom: dateKey,
      recipesRestored: counts.recipes,
      recipeDraftsRestored: counts.recipeDrafts,
      recipeVariantsRestored: counts.recipeVariants,
    };
  },

  exportEncrypted(ownerId: string, password: string): EncryptedBackupPayload {
    if (!password || password.length < MIN_PASSWORD_LENGTH) {
      throw AppError.badRequest(`A senha deve ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    }

    const data = backupRepository.gatherOwnerData(ownerId);
    const plaintext = Buffer.from(JSON.stringify(data), 'utf-8');

    const salt = randomBytes(SALT_LENGTH);
    const iv = randomBytes(IV_LENGTH);
    const key = deriveKey(password, salt);

    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // AC2 — explicit, separate integrity hash of the ciphertext (on top of
    // GCM's own auth tag), so "verify by hash before importing" is a real,
    // visible step rather than something silently folded into decryption.
    const sha256 = createHash('sha256').update(ciphertext).digest('hex');

    return {
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      ciphertext: ciphertext.toString('hex'),
      sha256,
      createdAt: new Date().toISOString(),
    };
  },

  importEncrypted(ownerId: string, password: string, file: EncryptedBackupPayload): ImportEncryptedResult {
    const ciphertext = Buffer.from(file.ciphertext, 'hex');

    // AC3, step 1 — verify integrity BEFORE attempting decryption at all.
    const recomputedHash = createHash('sha256').update(ciphertext).digest('hex');
    if (recomputedHash !== file.sha256) {
      throw AppError.badRequest('Arquivo corrompido ou adulterado: a verificação de integridade falhou.');
    }

    // AC3, step 2 — hash matched; now attempt decryption. A wrong password
    // (or, astronomically unlikely, a tampered ciphertext that still
    // hash-matches) makes GCM's own auth-tag check throw here.
    let plaintext: Buffer;
    try {
      const salt = Buffer.from(file.salt, 'hex');
      const iv = Buffer.from(file.iv, 'hex');
      const authTag = Buffer.from(file.authTag, 'hex');
      const key = deriveKey(password, salt);
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw AppError.badRequest('Senha incorreta ou arquivo inválido.');
    }

    let data: OwnerBackupData;
    try {
      data = JSON.parse(plaintext.toString('utf-8')) as OwnerBackupData;
    } catch {
      throw AppError.badRequest('Senha incorreta ou arquivo inválido.');
    }

    const merged = backupRepository.mergeOwnerData(ownerId, data);
    return {
      imported: {
        recipes: merged.recipes?.length ?? 0,
        pantryItems: merged.pantryItems?.length ?? 0,
        cookHistoryEntries: merged.cookHistoryEntries?.length ?? 0,
        recipeNotes: merged.recipeNotes?.length ?? 0,
      },
    };
  },
};
