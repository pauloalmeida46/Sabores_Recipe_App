import { store } from '../../db/store';
import { SyncLogEntry } from './sync.types';

export const syncRepository = {
  /** This owner's changelog entries strictly after `since` (ISO timestamp), oldest-first. */
  listChangesSince(ownerId: string, since: string): SyncLogEntry[] {
    return store.syncLog
      .filter((entry) => entry.ownerId === ownerId && entry.changedAt > since)
      .sort((a, b) => a.changedAt.localeCompare(b.changedAt));
  },
};
