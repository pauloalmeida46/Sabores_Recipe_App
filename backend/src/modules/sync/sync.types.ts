/**
 * US-064 (RF111-112) — cross-device sync changelog.
 *
 * Honesty note (see sync.service.ts for the full design rationale): this
 * backend has no WebSocket/SSE/push infrastructure, so there is no literal
 * server-push "real-time" here. `SyncLogEntry` is an append-only log of
 * "something changed" events that a polling client reads via
 * `GET /api/sync/changes?since=...` — a real, correct mechanism for both
 * propagating changes between devices and catching a device up after it was
 * offline, just not literal push.
 */
export type SyncEntityType = 'pantry' | 'favorite' | 'plan';

export interface SyncLogEntry {
  id: string;
  ownerId: string;
  entity: SyncEntityType;
  /** The changed record's own id (a pantry item id, a recipe id for a favorite toggle, or a `${weekday}:${meal}` slot key for a plan change). */
  entityId: string;
  changedAt: string;
}
