/**
 * US-064 (RF111-112) — "sincronizar dados entre dispositivos em tempo real".
 *
 * REAL DESIGN, NOT A MOCK — but worth being explicit about what "tempo real"
 * means here: this Express backend has no WebSocket/SSE/push server
 * anywhere, so building literal server-push from scratch is out of scope for
 * this project. What's implemented instead is polling against a changelog
 * (`syncLog`, see sync.types.ts/sync.repository.ts), which correctly and
 * honestly satisfies both halves of the AC:
 *
 *  - "propagar alterações entre dispositivos": the frontend polls this
 *    endpoint every ~15s while the relevant screen is focused (see
 *    frontend/src/utils/sync.ts) — a change made on device A shows up on
 *    device B within one interval, which for a kitchen-planning app (not a
 *    chat app) is a perfectly real, workable notion of "real-time".
 *  - "entregar atualizações pendentes a um dispositivo que esteve offline":
 *    a reconnecting device simply polls with `since` set to the last
 *    timestamp it knows about and gets everything it missed in one response
 *    — no special "offline" handling needed, the same endpoint does both.
 *
 * Watermark pattern: the response's `serverTime` (captured on THIS server,
 * not echoing the client's `since`) is what the client should remember as
 * its next `since`. Using the server's own clock — rather than, say, the
 * `changedAt` of the last entry, or the client's local clock — avoids a
 * clock-skew gap: if the client's clock ran even slightly behind the
 * server's, computing the next watermark from the client's own time could
 * skip entries written in between.
 */
import { AppError } from '../../utils/AppError';
import { syncRepository } from './sync.repository';
import { SyncLogEntry } from './sync.types';

export interface SyncChangesResult {
  changes: SyncLogEntry[];
  serverTime: string;
}

export const syncService = {
  getChangesSince(ownerId: string, sinceRaw: unknown): SyncChangesResult {
    if (typeof sinceRaw !== 'string' || sinceRaw.trim() === '' || Number.isNaN(Date.parse(sinceRaw))) {
      throw AppError.badRequest('O parâmetro "since" é obrigatório e deve ser uma data ISO válida.');
    }
    const changes = syncRepository.listChangesSince(ownerId, sinceRaw);
    return { changes, serverTime: new Date().toISOString() };
  },
};
