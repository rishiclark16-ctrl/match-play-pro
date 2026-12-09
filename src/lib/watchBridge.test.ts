import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  __resetWatchPairingForTests, PAIR_COOLDOWN_MS, pairWatchIfNeeded, watchBridgeAvailable, watchNeedsPairing,
  type PairDeps, type WatchStatus,
} from './watchBridge';

const ready: WatchStatus = { supported: true, activated: true, paired: true, watchAppInstalled: true, watchHasSession: false, watchUserId: '' };

function deps(status: WatchStatus, token: { tokenHash: string; userId: string } | null = { tokenHash: 'h1', userId: 'u1' }) {
  const sent: [string, string][] = [];
  let tokens = 0;
  let clock = 1_000_000;
  const d: PairDeps & { sent: typeof sent; tokens: () => number; advance: (ms: number) => void } = {
    getStatus: async () => status,
    requestToken: async () => { tokens++; return token; },
    send: async (h, u) => { sent.push([h, u]); },
    now: () => clock,
    sent,
    tokens: () => tokens,
    advance: ms => { clock += ms; },
  };
  return d;
}

describe('watchNeedsPairing', () => {
  it('needs a paired watch with MATCH installed and no session for this user', () => {
    expect(watchNeedsPairing(ready, 'u1')).toBe(true);
    expect(watchNeedsPairing({ ...ready, watchHasSession: true, watchUserId: 'u1' }, 'u1')).toBe(false);
    expect(watchNeedsPairing({ ...ready, watchHasSession: true, watchUserId: 'someone-else' }, 'u1')).toBe(true);
  });

  it('never pairs without a watch, the app on it, or a signed-in user', () => {
    expect(watchNeedsPairing({ supported: false }, 'u1')).toBe(false);
    expect(watchNeedsPairing({ ...ready, paired: false }, 'u1')).toBe(false);
    expect(watchNeedsPairing({ ...ready, watchAppInstalled: false }, 'u1')).toBe(false);
    expect(watchNeedsPairing({ ...ready, activated: false }, 'u1')).toBe(false);
    expect(watchNeedsPairing(ready, null)).toBe(false);
    expect(watchNeedsPairing(null, 'u1')).toBe(false);
  });
});

describe('pairWatchIfNeeded', () => {
  beforeEach(() => __resetWatchPairingForTests());

  it('mints a token and sends it to the watch', async () => {
    const d = deps(ready);
    expect(await pairWatchIfNeeded('u1', d)).toBe('paired');
    expect(d.sent).toEqual([['h1', 'u1']]);
  });

  it('does nothing when the watch is already signed in as this user', async () => {
    const d = deps({ ...ready, watchHasSession: true, watchUserId: 'u1' });
    expect(await pairWatchIfNeeded('u1', d)).toBe('not_needed');
    expect(d.tokens()).toBe(0);
  });

  it('mints at most one token a minute unless the watch asks', async () => {
    const d = deps(ready);
    await pairWatchIfNeeded('u1', d);
    expect(await pairWatchIfNeeded('u1', d)).toBe('throttled');
    expect(await pairWatchIfNeeded('u1', d, true)).toBe('paired');
    d.advance(PAIR_COOLDOWN_MS + 1);
    expect(await pairWatchIfNeeded('u1', d)).toBe('paired');
    expect(d.tokens()).toBe(3);
  });

  it('refuses a token for a different user (account switched mid-request)', async () => {
    const d = deps(ready, { tokenHash: 'h', userId: 'u2' });
    expect(await pairWatchIfNeeded('u1', d)).toBe('failed');
    expect(d.sent).toEqual([]);
  });

  it('reports failure instead of throwing', async () => {
    const d = deps(ready, null);
    expect(await pairWatchIfNeeded('u1', d)).toBe('failed');
    const broken: PairDeps = { ...d, getStatus: async () => { throw new Error('no plugin'); } };
    __resetWatchPairingForTests();
    expect(await pairWatchIfNeeded('u1', broken)).toBe('failed');
  });

  it('is off on the web', () => {
    expect(watchBridgeAvailable()).toBe(false);
  });
});

describe('the watch app ships the same public backend config as the phone', () => {
  it('Supabase URL and publishable key match .env.production', () => {
    const root = resolve(__dirname, '../..');
    const env = readFileSync(resolve(root, '.env.production'), 'utf8');
    const swift = readFileSync(resolve(root, 'ios/App/MatchWatch/Core/API.swift'), 'utf8');
    const url = env.match(/VITE_SUPABASE_URL="?([^"\n]+)"?/)?.[1];
    const key = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="?([^"\n]+)"?/)?.[1];
    expect(url).toBeTruthy();
    expect(key).toBeTruthy();
    expect(swift).toContain(`URL(string: "${url}")`);
    expect(swift).toContain(`anonKey: "${key}"`);
  });
});
