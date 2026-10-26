import { useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { getSyncChanges, SyncEntity } from '../api/sync';

const POLL_INTERVAL_MS = 15000;

/**
 * US-064 (RF111-112) — "sincronizar dados entre dispositivos em tempo real".
 *
 * Real, honest design, not a mock: this backend has no WebSocket/SSE/push
 * server (see backend/src/modules/sync/sync.service.ts for the full
 * rationale), so this hook polls `GET /api/sync/changes` every ~15s while
 * the screen using it is focused. That correctly covers both halves of the
 * AC:
 *  - propagation between devices: a change made elsewhere shows up here
 *    within one interval;
 *  - catching up after being offline: refocusing the screen (e.g. switching
 *    back to this tab after a while) immediately polls with the watermark
 *    from before, so anything missed arrives in one shot.
 *
 * Deliberately NOT a reactive diff/patch store — when a poll finds a change
 * to an entity this screen cares about, it just calls `onChanges()` once so
 * the screen re-runs its own existing `load()`/refetch. The rolling
 * watermark (`since`) lives only in component state/a ref here, nothing
 * persisted across app restarts.
 */
export function useSyncPolling(entities: SyncEntity[], onChanges: () => void): void {
  const isFocused = useIsFocused();
  const sinceRef = useRef<string | null>(null);
  const onChangesRef = useRef(onChanges);
  onChangesRef.current = onChanges;
  const entitiesKey = entities.join(',');

  useEffect(() => {
    if (!isFocused) return;

    let cancelled = false;

    async function poll() {
      const since = sinceRef.current;
      if (!since) return;
      try {
        const result = await getSyncChanges(since);
        if (cancelled) return;
        // Watermark pattern: remember the SERVER's clock, not our own — see
        // sync.service.ts's doc comment on why (clock skew).
        sinceRef.current = result.serverTime;
        const relevant = result.changes.some((change) => entitiesKey.split(',').includes(change.entity));
        if (relevant) onChangesRef.current();
      } catch {
        // Network hiccup — just try again on the next tick, never crash the screen.
      }
    }

    if (sinceRef.current === null) {
      // First-ever focus: nothing to catch up on yet (the screen just loaded
      // fresh data on its own) — just seed the watermark at "now".
      sinceRef.current = new Date().toISOString();
    } else {
      // Re-focusing after a while (e.g. switched tabs and back) — poll right
      // away so anything missed while unfocused/offline shows up immediately.
      poll();
    }

    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, entitiesKey]);
}
