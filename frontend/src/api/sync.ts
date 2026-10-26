import { apiGet } from './client';

/** Local mirror of app/backend/src/modules/sync/sync.types.ts. */
export type SyncEntity = 'pantry' | 'favorite' | 'plan';

export interface SyncChange {
  id: string;
  ownerId: string;
  entity: SyncEntity;
  entityId: string;
  changedAt: string;
}

export interface SyncChangesResult {
  changes: SyncChange[];
  /** Server's own clock, captured when it answered — remember this as the next `since` (see utils/sync.ts). */
  serverTime: string;
}

/**
 * US-064 — polls the changelog for everything that changed for this account
 * since `since` (an ISO timestamp). See utils/sync.ts's `useSyncPolling` for
 * how screens use this.
 */
export function getSyncChanges(since: string): Promise<SyncChangesResult> {
  return apiGet<SyncChangesResult>(`/sync/changes?since=${encodeURIComponent(since)}`);
}
