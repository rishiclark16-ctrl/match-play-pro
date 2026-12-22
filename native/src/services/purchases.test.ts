/** Purchases: what happens with the sync-subscription response after a purchase or restore. */
import { describe, expect, it, mock } from 'bun:test';
import * as logger from '../shims/logger';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

let refresh: { error: unknown } = { error: null };
let invoke: () => Promise<{ data?: unknown; error: unknown }> = async () => ({ error: null });
const calls: unknown[][] = [];
let pro = true;
let buy: () => Promise<unknown>;

const info = () => ({
  entitlements: { active: pro ? { Pro: { isActive: true, productIdentifier: 'pro_annual', expirationDate: '2027-01-01T00:00:00Z', willRenew: true } } : {} },
  managementURL: null,
});

mock.module('react-native', () => ({ Platform: { OS: 'ios' } }));
mock.module('react-native-purchases', () => ({
  LOG_LEVEL: { WARN: 'WARN' },
  default: {
    configure: () => {}, setLogLevel: () => {},
    getOfferings: async () => ({ current: { availablePackages: [{ identifier: '$rc_annual' }] } }),
    purchasePackage: () => buy(),
    restorePurchases: async () => info(),
  },
}));
mock.module('../supabase', () => ({
  // Every export of ../supabase: bun shares module mocks across test files on CI.
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon',
  supabase: {
    auth: { refreshSession: async () => { calls.push(['refresh']); return refresh; } },
    functions: { invoke: async (name: string, opts: unknown) => { calls.push([name, opts]); return invoke(); } },
  },
}));
mock.module('../../../src/lib/logger', () => logger);
mock.module('@/lib/logger', () => logger);

const p = await import('./purchases');

const test = (name: string, fn: () => Promise<void>) => it(name, () => {
  calls.length = 0; refresh = { error: null }; invoke = async () => ({ error: null }); pro = true;
  buy = async () => ({ customerInfo: info() });
  return fn();
});
const state = { isPro: true, activeSubscription: 'pro_annual', expirationDate: '2027-01-01T00:00:00Z', willRenew: true };

describe('sync-subscription', () => {
  test('refreshes the session, then sends the same body as the web', async () => {
    expect(await p.syncSubscriptionToSupabase({ ...state, managementUrl: 'x' })).toBe(true);
    expect(calls).toEqual([['refresh'], ['sync-subscription', { body: state }]]);
  });
  test('a dead session does not call the function', async () => {
    refresh = { error: new Error('expired') };
    expect(await p.syncSubscriptionToSupabase({ ...state, managementUrl: null })).toBe(false);
    expect(calls).toHaveLength(1);
  });
  test('an error or a throw is false, never an exception', async () => {
    invoke = async () => ({ error: new Error('500') });
    expect(await p.syncSubscriptionToSupabase({ ...state, managementUrl: null })).toBe(false);
    invoke = async () => { throw new Error('offline'); };
    expect(await p.syncSubscriptionToSupabase({ ...state, managementUrl: null })).toBe(false);
  });
});

describe('purchase and restore', () => {
  test('a purchase Apple confirmed still unlocks when the sync fails', async () => {
    invoke = async () => ({ error: new Error('500') });
    expect(await p.purchasePackage('$rc_annual')).toMatchObject({ success: true, customerInfo: { isPro: true } });
  });
  test('cancel is not an error', async () => {
    buy = async () => { throw { userCancelled: true }; };
    expect(await p.purchasePackage('$rc_annual')).toEqual({ success: false, cancelled: true });
    expect(calls).toHaveLength(0);
  });
  test('unknown plan and no entitlement say so', async () => {
    expect((await p.purchasePackage('nope')).error).toContain('not available');
    pro = false;
    expect(await p.purchasePackage('$rc_annual')).toMatchObject({ success: false, error: 'Purchase did not unlock Pro' });
  });
  test('restore syncs either way and explains when there is nothing', async () => {
    expect((await p.restorePurchases()).success).toBe(true);
    pro = false;
    const res = await p.restorePurchases();
    expect(res.success).toBe(false);
    expect(res.error).toContain('No active MATCH Pro');
    expect(calls.filter(c => c[0] === 'sync-subscription')).toHaveLength(2);
  });
});
