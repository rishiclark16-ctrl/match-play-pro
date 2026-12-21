import { useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useOnResume } from '@/hooks/useOnResume';
import {
  nativePairDeps, onWatchEvent, pairWatchIfNeeded, signOutWatch, watchBridgeAvailable,
} from '@/lib/watchBridge';

/**
 * Keeps the MATCH Apple Watch app signed in as whoever is signed in on the phone
 * (see src/lib/watchBridge.ts). iPhone only; does nothing elsewhere.
 */
export function useWatchPairing(): void {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const available = watchBridgeAvailable();
  const previousUser = useRef<string | null>(null);

  // Signed in (or a different user): pair. Signed out: sign the watch out too.
  // An ask the plugin kept from before the app was open comes in `status().pendingAsk`.
  useEffect(() => {
    if (!available) return;
    const before = previousUser.current;
    previousUser.current = userId;
    if (userId) {
      void pairWatchIfNeeded(userId, nativePairDeps);
    } else if (before) {
      void signOutWatch();
    }
  }, [available, userId]);

  useOnResume(() => {
    if (userId) void pairWatchIfNeeded(userId, nativePairDeps);
  }, available && !!userId);

  // The watch app asks when it's opened signed out or its token was refused (answered
  // even inside the cooldown); its state changes when MATCH is installed on it or it's
  // swapped for another watch. The plugin holds an ask until this listener is added.
  useEffect(() => {
    if (!available || !userId) return;
    const handles = [
      onWatchEvent('needsPairing', ask => void pairWatchIfNeeded(userId, nativePairDeps, ask ?? true)),
      onWatchEvent('statusChanged', () => void pairWatchIfNeeded(userId, nativePairDeps)),
    ];
    return () => {
      for (const h of handles) void h?.then(handle => handle.remove());
    };
  }, [available, userId]);
}
