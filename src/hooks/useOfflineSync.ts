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

  // Update pending count
  const updatePendingCount = useCallback(async () => {
    const count = await getPendingCount();
    setPendingCount(count);
  }, []);

  // Sync all pending scores to server
  const syncNow = useCallback(async () => {
    if (!isOnline || isSyncing) return;

    setIsSyncing(true);

    try {
      const unsyncedScores = await getUnsyncedScores();

      if (unsyncedScores.length === 0) {
        setIsSyncing(false);
        return;
      }

      // Only the latest entry per player and hole is sent; older entries for the same
      // hole are marked done. (Replaying them in any order could overwrite a correction.)
      const latest = new Map<string, (typeof unsyncedScores)[number]>();
      for (const sc of unsyncedScores) {
        const k = `${sc.playerId}:${sc.holeNumber}`;
        const prev = latest.get(k);
        if (!prev || sc.timestamp > prev.timestamp) latest.set(k, sc);
      }
      const superseded = unsyncedScores.filter(sc => latest.get(`${sc.playerId}:${sc.holeNumber}`) !== sc);

      let syncedCount = 0;
      let lastError: unknown = null;
      for (const score of latest.values()) {
        try {
          const { error } = await supabase
            .from('scores')
            .upsert(
              {
                round_id: score.roundId,
                player_id: score.playerId,
                hole_number: score.holeNumber,
                strokes: score.strokes,
              },
              {
                onConflict: 'player_id,hole_number', // the only unique constraint on scores (Notion 09.2 M11)
              }
            );

          if (error) throw error;
          await markScoreSynced(score.id);
          syncedCount++;
        } catch (err) {
          // Individual score sync failed - stays queued, will retry later
          lastError = err;
        }
      }

      if (!lastError) {
        for (const sc of superseded) await markScoreSynced(sc.id);
      }

      // Cleanup old synced scores
      await cleanupSyncedScores();
      await updatePendingCount();

      if (lastError) {
        logger.error('[OfflineSync] score sync failed', lastError);
        hapticWarning();
        toast.error(
          syncedCount > 0
            ? `Synced ${syncedCount} of ${latest.size} scores — will retry the rest`
            : 'Scores not synced yet — will retry'
        );
      } else {
        hapticSuccess();
        toast.success('Scores synced successfully');
      }
    } catch {
      hapticWarning();
      toast.error('Failed to sync some scores');
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, isSyncing, updatePendingCount]);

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
