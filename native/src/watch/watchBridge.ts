/**
 * Apple Watch pairing for the React Native app. The decisions (when to pair, the
 * one-a-minute cooldown, answering an ask, a token still in flight) are the web app's,
 * imported read-only from `@/lib/watchBridge`; only the transport differs: the local
 * Expo module `WatchBridge` (native/modules/watch-bridge) instead of the Capacitor plugin,
 * and the native Supabase client for the `watch-api/pair` call (the user's JWT).
 */
import { WatchBridge, type WatchAsk, type WatchStatus } from '../../modules/watch-bridge';
import { pairWatchIfNeeded, watchNeedsPairing, type PairDeps, type PairResult } from '@/lib/watchBridge';
import { supabase } from '../supabase';
import { logger } from '@/lib/logger';

export { pairWatchIfNeeded, watchNeedsPairing };
export type { PairDeps, PairResult, WatchAsk, WatchStatus };

/** iPhone with the module linked. False on Android, web and Expo Go. */
export function watchBridgeAvailable(): boolean {
  return WatchBridge != null;
}

/** Asks `watch-api` for a one-time sign-in token for the signed-in user. */
export async function requestPairingToken(): Promise<{ tokenHash: string; userId: string } | null> {
  const { data, error } = await supabase.functions.invoke('watch-api/pair', { method: 'POST' });
  if (error || typeof data?.tokenHash !== 'string' || typeof data?.userId !== 'string') {
    logger.warn('watch-api pair failed', { data: { error: error?.message ?? 'bad response' } });
    return null;
  }
  return { tokenHash: data.tokenHash, userId: data.userId };
}

export const nativePairDeps: PairDeps = {
  getStatus: () => (WatchBridge ? WatchBridge.status() : Promise.resolve({ supported: false })),
  requestToken: requestPairingToken,
  send: async (tokenHash, userId) => {
    if (!WatchBridge) throw new Error('WatchBridge not available');
    await WatchBridge.sendPairing({ tokenHash, userId });
  },
};

export function signOutWatch(): Promise<unknown> {
  if (!WatchBridge) return Promise.resolve();
  return WatchBridge.signOut().catch(err => logger.warn('Apple Watch sign-out failed', { data: { error: String(err) } }));
}

export function onWatchEvent(event: 'needsPairing', listener: (ask: WatchAsk) => void): { remove: () => void } | null;
export function onWatchEvent(event: 'statusChanged', listener: (status: WatchStatus) => void): { remove: () => void } | null;
export function onWatchEvent(
  event: 'needsPairing' | 'statusChanged',
  listener: ((ask: WatchAsk) => void) | ((status: WatchStatus) => void),
): { remove: () => void } | null {
  if (!WatchBridge) return null;
  return event === 'needsPairing'
    ? WatchBridge.addListener('needsPairing', listener as (ask: WatchAsk) => void)
    : WatchBridge.addListener('statusChanged', listener as (status: WatchStatus) => void);
}
