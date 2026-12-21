import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  __resetWatchPairingForTests, ASK_TTL_MS, PAIR_COOLDOWN_MS, pairWatchIfNeeded, TOKEN_IN_FLIGHT_MS,
  watchBridgeAvailable, watchNeedsPairing,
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

describe('when the watch asks for a token (late or refused tokens)', () => {
  beforeEach(() => __resetWatchPairingForTests());

  function tokens(d: ReturnType<typeof deps>) {
    let n = 0;
    d.requestToken = async () => ({ tokenHash: `h${++n}`, userId: 'u1' });
  }

  it('believes the ask over a stale application context that still says signed in', async () => {
    const d = deps({ ...ready, watchHasSession: true, watchUserId: 'u1' });
    expect(await pairWatchIfNeeded('u1', d)).toBe('not_needed');
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_000 })).toBe('paired');
  });

  it('still needs a paired watch with MATCH installed', async () => {
    const d = deps({ ...ready, watchAppInstalled: false });
    expect(await pairWatchIfNeeded('u1', d, true)).toBe('not_needed');
    expect(d.tokens()).toBe(0);
  });

  it('answers a refused token at once, inside the cooldown', async () => {
    const d = deps(ready);
    tokens(d);
    expect(await pairWatchIfNeeded('u1', d)).toBe('paired');
    d.advance(5_000);
    expect(await pairWatchIfNeeded('u1', d)).toBe('throttled');
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_005_000, failedTokenHash: 'h1' })).toBe('paired');
    expect(d.sent.map(s => s[0])).toEqual(['h1', 'h2']);
  });

  it("doesn't replace a newer token that's still on its way", async () => {
    const d = deps(ready);
    tokens(d);
    await pairWatchIfNeeded('u1', d); // h1
    await pairWatchIfNeeded('u1', d, true); // h2 (invalidates h1)
    // h1 reaches the watch late and is refused; h2 is behind it in the queue.
    expect(await pairWatchIfNeeded('u1', d, { failedTokenHash: 'h1' })).toBe('pending');
    expect(d.sent.length).toBe(2);
    // h2 refused too: mint another.
    expect(await pairWatchIfNeeded('u1', d, { failedTokenHash: 'h2' })).toBe('paired');
    // Long after the last send, an old token is no reason to wait.
    d.advance(TOKEN_IN_FLIGHT_MS + 1);
    expect(await pairWatchIfNeeded('u1', d, { failedTokenHash: 'h1' })).toBe('paired');
    expect(d.sent.length).toBe(4);
  });

  it('acts on an ask the plugin kept from before the app was listening', async () => {
    const d = deps({ ...ready, watchHasSession: true, watchUserId: 'u1', pendingAsk: { askedAt: 1_000_000 } });
    expect(await pairWatchIfNeeded('u1', d)).toBe('paired');
    expect(d.tokens()).toBe(1);
  });

  it('answers each ask once, though it arrives both as an event and in status()', async () => {
    const d = deps({ ...ready, watchHasSession: true, watchUserId: 'u1', pendingAsk: { askedAt: 1_000_000 } });
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_000 })).toBe('paired');
    expect(await pairWatchIfNeeded('u1', d)).toBe('not_needed');
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_000 })).toBe('not_needed');
    // A newer ask is a new question.
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_001 })).toBe('paired');
    expect(d.tokens()).toBe(2);
  });

  it('treats a very old ask as a plain check', async () => {
    const d = deps(ready);
    await pairWatchIfNeeded('u1', d);
    d.advance(ASK_TTL_MS + 1);
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_000 })).toBe('paired'); // cooldown long over anyway
    expect(await pairWatchIfNeeded('u1', d, { askedAt: 1_000_000 })).toBe('throttled');
  });

  it('shares one attempt between simultaneous checks, but an ask after a throttled check gets its own', async () => {
    const d = deps(ready);
    const [a, b] = await Promise.all([pairWatchIfNeeded('u1', d), pairWatchIfNeeded('u1', d)]);
    expect([a, b]).toEqual(['paired', 'paired']);
    expect(d.tokens()).toBe(1);

    const [plain, ask] = await Promise.all([pairWatchIfNeeded('u1', d), pairWatchIfNeeded('u1', d, true)]);
    expect(plain).toBe('throttled');
    expect(ask).toBe('paired');
    expect(d.tokens()).toBe(2);
  });
});

describe('the phone plugin, the watch and this file speak the same WatchConnectivity payloads', () => {
  const root = resolve(__dirname, '../..');
  const plugin = readFileSync(resolve(root, 'ios/App/App/WatchBridgePlugin.swift'), 'utf8');
  const watch = readFileSync(resolve(root, 'ios/App/MatchWatch/Core/Models.swift'), 'utf8');

  it('uses the same keys on both sides', () => {
    for (const key of ['"needsPairing"', '"askedAt"', '"failedTokenHash"', '"pair"', '"tokenHash"', '"userId"', '"signOut"', '"hasSession"']) {
      expect(plugin).toContain(key);
      expect(watch).toContain(key);
    }
  });

  it('exposes the status and event fields this file reads', () => {
    for (const key of ['"activated"', '"paired"', '"watchAppInstalled"', '"reachable"', '"watchHasSession"', '"watchUserId"', '"pendingAsk"']) {
      expect(plugin).toContain(key);
    }
    expect(plugin).toContain('retainUntilConsumed: true'); // asks wait for a listener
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
