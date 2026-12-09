/**
 * Pairs the MATCH Apple Watch app with the signed-in user.
 *
 * The watch can't run this web app, so it talks to Supabase itself with its own
 * session. The phone starts that session: it asks the `watch-api` edge function for
 * a one-time sign-in token and hands it to the watch over WatchConnectivity
 * (native plugin ios/App/App/WatchBridgePlugin.swift). The watch exchanges it for
 * its own refresh token, so the two never share (or rotate) one.
 *
 * Pairing happens when the app starts or resumes, when the watch app asks (opened
 * while signed out), and when the watch's state changes, and only if a watch with
 * MATCH installed is paired and isn't already signed in as this user.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';

export interface WatchStatus {
  supported: boolean;
  activated?: boolean;
  paired?: boolean;
  watchAppInstalled?: boolean;
  watchHasSession?: boolean;
  /** '' when the watch hasn't reported one. */
  watchUserId?: string;
}

interface WatchBridgePlugin {
  status(): Promise<WatchStatus>;
  sendPairing(options: { tokenHash: string; userId: string }): Promise<{ queued: boolean }>;
  signOut(): Promise<{ queued: boolean }>;
  addListener(event: 'needsPairing' | 'statusChanged', listener: () => void): Promise<PluginListenerHandle>;
}

const WatchBridge = registerPlugin<WatchBridgePlugin>('WatchBridge');

/** Only on the iPhone app: the plugin doesn't exist on the web or Android. */
export function watchBridgeAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('WatchBridge');
}

/** True when there's a watch with MATCH on it that isn't signed in as `userId`. */
export function watchNeedsPairing(status: WatchStatus | null, userId: string | null | undefined): boolean {
  if (!status?.supported || !userId) return false;
  if (!status.activated || !status.paired || !status.watchAppInstalled) return false;
  return !status.watchHasSession || status.watchUserId !== userId;
}

export type PairResult = 'paired' | 'not_needed' | 'throttled' | 'failed';

export interface PairDeps {
  getStatus: () => Promise<WatchStatus>;
  requestToken: () => Promise<{ tokenHash: string; userId: string } | null>;
  send: (tokenHash: string, userId: string) => Promise<void>;
  now?: () => number;
}

/** Don't mint a new token more than once a minute: the watch may take a moment to report back. */
export const PAIR_COOLDOWN_MS = 60_000;

let lastPairAt = 0;

/** Pairs if needed. `force` skips the cooldown (the watch app itself asked). */
export async function pairWatchIfNeeded(userId: string, deps: PairDeps, force = false): Promise<PairResult> {
  const now = deps.now?.() ?? Date.now();
  try {
    const status = await deps.getStatus();
    if (!watchNeedsPairing(status, userId)) return 'not_needed';
    if (!force && now - lastPairAt < PAIR_COOLDOWN_MS) return 'throttled';
    lastPairAt = now;
    const token = await deps.requestToken();
    if (!token || token.userId !== userId) return 'failed';
    await deps.send(token.tokenHash, userId);
    return 'paired';
  } catch (err) {
    logger.warn('Apple Watch pairing failed', { data: { error: String(err) } });
    return 'failed';
  }
}

/** Test seam: forget the cooldown. */
export function __resetWatchPairingForTests() {
  lastPairAt = 0;
}

async function requestPairingToken(): Promise<{ tokenHash: string; userId: string } | null> {
  const { data, error } = await supabase.functions.invoke('watch-api/pair', { method: 'POST' });
  if (error || typeof data?.tokenHash !== 'string' || typeof data?.userId !== 'string') {
    logger.warn('watch-api pair failed', { data: { error: error?.message ?? 'bad response' } });
    return null;
  }
  return { tokenHash: data.tokenHash, userId: data.userId };
}

/** The real plugin and edge function, for the app. */
export const nativePairDeps: PairDeps = {
  getStatus: () => WatchBridge.status(),
  requestToken: requestPairingToken,
  send: async (tokenHash, userId) => { await WatchBridge.sendPairing({ tokenHash, userId }); },
};

export function signOutWatch(): Promise<unknown> {
  if (!watchBridgeAvailable()) return Promise.resolve();
  return WatchBridge.signOut().catch(err => logger.warn('Apple Watch sign-out failed', { data: { error: String(err) } }));
}

export function onWatchEvent(event: 'needsPairing' | 'statusChanged', listener: () => void): Promise<PluginListenerHandle> | null {
  if (!watchBridgeAvailable()) return null;
  return WatchBridge.addListener(event, listener);
}
