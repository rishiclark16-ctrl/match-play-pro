import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../data';
import { nativePairDeps, onWatchEvent, pairWatchIfNeeded, signOutWatch, watchBridgeAvailable } from './watchBridge';

/**
 * Keeps the MATCH Apple Watch app signed in as whoever is signed in on the phone.
 * React Native port of src/hooks/useWatchPairing.ts: pair on sign-in, on returning to
 * the foreground, when the watch asks and when its state changes; sign the watch out
 * when the phone signs out. Mount once, inside AuthProvider. Does nothing off iPhone.
 */
export function useWatchPairing(): void {
  const { userId } = useAuth();
  const available = watchBridgeAvailable();
  const previousUser = useRef<string | null>(null);

  useEffect(() => {
    if (!available) return;
    const before = previousUser.current;
    previousUser.current = userId;
    if (userId) void pairWatchIfNeeded(userId, nativePairDeps);
    else if (before) void signOutWatch();
  }, [available, userId]);

  useEffect(() => {
    if (!available || !userId) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void pairWatchIfNeeded(userId, nativePairDeps);
    });
    return () => sub.remove();
  }, [available, userId]);

  // The module holds an ask from before JS listened and sends it when this listener is added.
  useEffect(() => {
    if (!available || !userId) return;
    const subs = [
      onWatchEvent('needsPairing', ask => void pairWatchIfNeeded(userId, nativePairDeps, ask ?? true)),
      onWatchEvent('statusChanged', () => void pairWatchIfNeeded(userId, nativePairDeps)),
    ];
    return () => subs.forEach(s => s?.remove());
  }, [available, userId]);
}
