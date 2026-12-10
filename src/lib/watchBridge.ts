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
 * while signed out, or the token it got was refused), and when the watch's state
 * changes, and only if a watch with MATCH installed is paired and isn't already
 * signed in as this user.
 *
 * Tokens travel by `transferUserInfo`, which can be late, so one can be stale on
 * arrival (expired after the project's Email OTP Expiration, 1 h by default, or
 * replaced: each new token invalidates the user's previous one). The watch then asks
 * for a fresh one, and an ask is answered even inside the one-a-minute cooldown.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';

/** The watch asking for a token ("needsPairing"). */
export interface WatchAsk {
  /** When the watch asked, ms since 1970. */
  askedAt?: number;
  /** The token the server just refused, if that's why it asks. */
  failedTokenHash?: string;
}

export interface WatchStatus {
  supported: boolean;
  activated?: boolean;
  paired?: boolean;
  watchAppInstalled?: boolean;
  reachable?: boolean;
  watchHasSession?: boolean;
  /** '' when the watch hasn't reported one. */
  watchUserId?: string;
  /** An ask that arrived before anything listened (e.g. the app was woken in the background). */
  pendingAsk?: WatchAsk | null;
}

interface WatchBridgePlugin {
  status(): Promise<WatchStatus>;
  sendPairing(options: { tokenHash: string; userId: string }): Promise<{ queued: boolean }>;
  signOut(): Promise<{ queued: boolean }>;
  addListener(event: 'needsPairing', listener: (ask: WatchAsk) => void): Promise<PluginListenerHandle>;
  addListener(event: 'statusChanged', listener: (status: WatchStatus) => void): Promise<PluginListenerHandle>;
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

/** `pending`: the watch asked about an older token, and the newer one is still on its way. */
export type PairResult = 'paired' | 'not_needed' | 'throttled' | 'pending' | 'failed';

export interface PairDeps {
  getStatus: () => Promise<WatchStatus>;
  requestToken: () => Promise<{ tokenHash: string; userId: string } | null>;
  send: (tokenHash: string, userId: string) => Promise<void>;
  now?: () => number;
}

/** Don't mint a new token more than once a minute: the watch may take a moment to report back. */
export const PAIR_COOLDOWN_MS = 60_000;
/** A token sent this recently may still be on its way to the watch (transferUserInfo is opportunistic). */
export const TOKEN_IN_FLIGHT_MS = 5 * 60_000;
/** An ask older than this (queued while the phone app wasn't running) is just a hint; the status decides. */
export const ASK_TTL_MS = 10 * 60_000;

let lastPairAt = 0;
let lastSent: { tokenHash: string; at: number } | null = null;
let inFlight: Promise<PairResult> | null = null;
/** The newest ask a token went out for: the same ask can arrive as an event and in `status()`. */
let lastAnsweredAskAt = 0;

function freshAsk(ask: WatchAsk | null | undefined, now: number): WatchAsk | null {
  if (!ask) return null;
  if (typeof ask.askedAt === 'number' && (now - ask.askedAt > ASK_TTL_MS || ask.askedAt <= lastAnsweredAskAt)) return null;
  return ask;
}

/**
 * Pairs if needed. `ask`: the watch asked (true, or the ask's details); then the
 * cooldown doesn't apply, and the watch's own word beats its application context
 * (which can arrive after the message). An ask stored natively (`status.pendingAsk`)
 * counts too. Concurrent calls share one attempt; an ask that comes in during a plain
 * check that didn't send a token gets its own attempt after it.
 */
export async function pairWatchIfNeeded(userId: string, deps: PairDeps, ask?: boolean | WatchAsk): Promise<PairResult> {
  while (inFlight) {
    const result = await inFlight;
    if (!ask || result === 'paired') return result;
  }
  // Cleared before anyone awaiting it resumes.
  const attempt: Promise<PairResult> = attemptPairing(userId, deps, ask).finally(() => {
    if (inFlight === attempt) inFlight = null;
  });
  inFlight = attempt;
  return attempt;
}

async function attemptPairing(userId: string, deps: PairDeps, ask?: boolean | WatchAsk): Promise<PairResult> {
  const now = deps.now?.() ?? Date.now();
  try {
    const status = await deps.getStatus();
    const watchAsk = freshAsk(ask === true ? {} : ask || null, now) ?? freshAsk(status.pendingAsk, now);
    if (watchAsk) {
      if (!watchNeedsPairing({ ...status, watchHasSession: false }, userId)) return 'not_needed';
      const newerOnItsWay = !!watchAsk.failedTokenHash && !!lastSent
        && watchAsk.failedTokenHash !== lastSent.tokenHash && now - lastSent.at < TOKEN_IN_FLIGHT_MS;
      // A new token would invalidate the one still travelling, and the watch would ask again.
      if (newerOnItsWay) return 'pending';
    } else {
      if (!watchNeedsPairing(status, userId)) return 'not_needed';
      if (now - lastPairAt < PAIR_COOLDOWN_MS) return 'throttled';
    }
    lastPairAt = now;
    const token = await deps.requestToken();
    if (!token || token.userId !== userId) return 'failed';
    await deps.send(token.tokenHash, userId);
    lastSent = { tokenHash: token.tokenHash, at: now };
    if (typeof watchAsk?.askedAt === 'number') lastAnsweredAskAt = Math.max(lastAnsweredAskAt, watchAsk.askedAt);
    return 'paired';
  } catch (err) {
    logger.warn('Apple Watch pairing failed', { data: { error: String(err) } });
    return 'failed';
  }
}

/** Test seam: forget the cooldown and the last token sent. */
export function __resetWatchPairingForTests() {
  lastPairAt = 0;
  lastSent = null;
  inFlight = null;
  lastAnsweredAskAt = 0;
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

export function onWatchEvent(event: 'needsPairing', listener: (ask: WatchAsk) => void): Promise<PluginListenerHandle> | null;
export function onWatchEvent(event: 'statusChanged', listener: (status: WatchStatus) => void): Promise<PluginListenerHandle> | null;
export function onWatchEvent(
  event: 'needsPairing' | 'statusChanged',
  listener: ((ask: WatchAsk) => void) | ((status: WatchStatus) => void),
): Promise<PluginListenerHandle> | null {
  if (!watchBridgeAvailable()) return null;
  return event === 'needsPairing'
    ? WatchBridge.addListener('needsPairing', listener as (ask: WatchAsk) => void)
    : WatchBridge.addListener('statusChanged', listener as (status: WatchStatus) => void);
}
