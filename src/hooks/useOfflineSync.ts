import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  queueScore,
  SCORE_QUEUED_EVENT,
  getUnsyncedScores,
  markScoreSynced,
  cleanupSyncedScores,
  getPendingCount
} from '@/lib/offlineDb';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { logger } from '@/lib/logger';
import { toast } from 'sonner';
import { replayScoreQueue, singleFlight } from '@/lib/scoreQueueReplay';
import { useOnResume } from '@/hooks/useOnResume';

type SyncListener = (syncing: boolean) => void;
const syncListeners = new Set<SyncListener>();
const countListeners = new Set<() => void>();

/** One app-wide replay of the queue; concurrent calls share it (plus one rerun). */
const replayAll = singleFlight(async () => {
  syncListeners.forEach(l => l(true));
  try {
    const r = await replayScoreQueue({
      load: getUnsyncedScores,
      send: async (sc) => {
        const { error } = await supabase.from('scores').upsert(
          { round_id: sc.roundId, player_id: sc.playerId, hole_number: sc.holeNumber, strokes: sc.strokes },
          { onConflict: 'player_id,hole_number' }, // the only unique constraint on scores (Notion 09.2 M11)
        );
        if (error) throw error;
      },
      done: (sc) => markScoreSynced(sc.id),
      hasUser: async () => !!(await supabase.auth.getSession()).data.session?.user,
      onDrop: (sc, err) => logger.error('[OfflineSync] dropped a queued score the server refused', err, {
        data: { roundId: sc.roundId, holeNumber: sc.holeNumber },
      }),
    });
    await cleanupSyncedScores().catch(() => {});
    if (r.sent > 0 && !r.stopped) { hapticSuccess(); toast.success('Scores synced successfully'); }
    else if (r.stopped && r.sent > 0) { hapticWarning(); toast.error(`Synced ${r.sent} scores — will retry the rest`); }
    return r;
  } catch (err) {
    logger.error('[OfflineSync] score sync failed', err);
    return { sent: 0, dropped: 0, stopped: true };
  } finally {
    syncListeners.forEach(l => l(false));
    countListeners.forEach(l => l());
  }
});

// Extended ServiceWorkerRegistration with Background Sync APIs (not in standard TS types)
interface SyncManager {
  register(tag: string): Promise<void>;
}
interface PeriodicSyncManager {
  register(tag: string, options?: { minInterval?: number }): Promise<void>;
}
interface ExtendedServiceWorkerRegistration extends ServiceWorkerRegistration {
  sync?: SyncManager;
  periodicSync?: PeriodicSyncManager;
}

// Background Sync tag
const SYNC_TAG = 'sync-scores';

/**
 * Check if Background Sync API is supported
 */
function isBackgroundSyncSupported(): boolean {
  return 'serviceWorker' in navigator && 'SyncManager' in window;
}

/**
 * Register for background sync
 */
async function registerBackgroundSync(): Promise<boolean> {
  if (!isBackgroundSyncSupported()) {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.ready as ExtendedServiceWorkerRegistration;
    await registration.sync?.register(SYNC_TAG);
    return true;
  } catch {
    return false;
  }
}

/**
 * Send Supabase config to service worker
 */
async function configureServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({
      type: 'SUPABASE_CONFIG',
      url: import.meta.env.VITE_SUPABASE_URL,
      key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    });
  } catch {
    // Service worker configuration failed - offline sync may not work
  }
}

/**
 * Register for periodic background sync (if supported)
 */
async function registerPeriodicSync(): Promise<boolean> {
  if (!('periodicSync' in ServiceWorkerRegistration.prototype)) {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    // Check permission
    const status = await navigator.permissions.query({
      name: 'periodic-background-sync' as PermissionName,
    });

    if (status.state === 'granted') {
      const extReg = registration as ExtendedServiceWorkerRegistration;
      await extReg.periodicSync?.register('sync-scores-periodic', {
        minInterval: 15 * 60 * 1000, // 15 minutes minimum
      });
      return true;
    }
  } catch {
    // Periodic sync registration failed
  }
  return false;
}

interface UseOfflineSyncReturn {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  backgroundSyncSupported: boolean;
  syncNow: () => Promise<void>;
  saveScoreOffline: (roundId: string, playerId: string, holeNumber: number, strokes: number) => Promise<void>;
}

/**
 * Hook for managing offline data sync
 * Automatically syncs when coming back online
 */
export function useOfflineSync(): UseOfflineSyncReturn {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [backgroundSyncSupported] = useState(isBackgroundSyncSupported);
  const swConfigured = useRef(false);

  useEffect(() => {
    const onSync: SyncListener = (v) => setIsSyncing(v);
    syncListeners.add(onSync);
    return () => { syncListeners.delete(onSync); };
  }, []);

  // Update pending count
  const updatePendingCount = useCallback(async () => {
    const count = await getPendingCount();
    setPendingCount(count);
  }, []);

  // Sync all pending scores to server: every round, one replay at a time (app-wide,
  // so nothing is stranded on the phone). Rules live in lib/scoreQueueReplay.
  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;
    await replayAll();
  }, []);

  // Save a score (queues offline if no connection)
  const saveScoreOffline = useCallback(async (
    roundId: string,
    playerId: string,
    holeNumber: number,
    strokes: number
  ) => {
    if (isOnline) {
      // Try to save directly
      try {
        const { error } = await supabase
          .from('scores')
          .upsert(
            {
              round_id: roundId,
              player_id: playerId,
              hole_number: holeNumber,
              strokes,
            },
            {
              onConflict: 'player_id,hole_number', // the only unique constraint on scores (Notion 09.2 M11)
            }
          );

        if (error) throw error;
        return;
      } catch (err) {
        // Online save failed - queue for offline sync
        logger.error('[OfflineSync] direct score save failed, queueing', err);
      }
    }

    // Queue for offline sync
    await queueScore(roundId, playerId, holeNumber, strokes);
    await updatePendingCount();

    // Register for background sync so it syncs even if app is closed
    if (backgroundSyncSupported) {
      registerBackgroundSync();
    }
  }, [isOnline, updatePendingCount, backgroundSyncSupported]);

  // Configure service worker with Supabase credentials
  useEffect(() => {
    if (!swConfigured.current) {
      configureServiceWorker();
      registerPeriodicSync();
      swConfigured.current = true;
    }
  }, []);

  // Listen for online/offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      hapticSuccess();
      toast.success('Back online');
    };

    const handleOffline = () => {
      setIsOnline(false);
      hapticWarning();
      toast.warning('You are offline - scores will sync when back online');

      // Register for background sync when going offline
      if (backgroundSyncSupported) {
        registerBackgroundSync();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    // The scorecard queues a score on the phone when a save fails.
    const handleQueued = () => { updatePendingCount(); };
    window.addEventListener(SCORE_QUEUED_EVENT, handleQueued);

    // Initial pending count
    updatePendingCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(SCORE_QUEUED_EVENT, handleQueued);
    };
  }, [updatePendingCount, backgroundSyncSupported]);

  useEffect(() => {
    countListeners.add(updatePendingCount);
    return () => { countListeners.delete(updatePendingCount); };
  }, [updatePendingCount]);

  // Launch: replay the whole queue (every round) once. Resume, visible tab and
  // reconnect replay it again.
  useEffect(() => { syncNow(); }, [syncNow]);
  useOnResume(() => { syncNow(); });

  // Auto-sync when coming back online
  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      // Small delay to ensure connection is stable
      const timer = setTimeout(() => {
        syncNow();
      }, 1000);

      return () => clearTimeout(timer);
    }
  }, [isOnline, pendingCount, syncNow]);

  return {
    isOnline,
    isSyncing,
    pendingCount,
    backgroundSyncSupported,
    syncNow,
    saveScoreOffline,
  };
}
