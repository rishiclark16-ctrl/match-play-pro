/** Purchases: what happens with the sync-subscription response after a purchase or restore. */
import { describe, expect, it, mock } from 'bun:test';
import * as logger from '../shims/logger';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

let refresh: { error: unknown } = { error: null };
let invoke: () => Promise<{ data?: unknown; error: unknown }> = async () => ({ error: null });
const calls: unknown[][] = [];
let pro = true;
let sdkUser = '$anon';
let session: string | null = 'u1';
let failLogins = 0;
let bought = 0;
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
    getAppUserID: async () => sdkUser,
    logIn: async (id: string) => { calls.push(['logIn', id]); if (failLogins > 0) { failLogins--; throw new Error('offline'); } sdkUser = id; },
    logOut: async () => { sdkUser = '$anon'; },
    getCustomerInfo: async () => info(),
    getOfferings: async () => ({ current: { availablePackages: [{ identifier: '$rc_annual' }] } }),
    purchasePackage: () => { bought++; return buy(); },
    restorePurchases: async () => info(),
  },
}));
mock.module('../supabase', () => ({
  // Every export of ../supabase: bun shares module mocks across test files on CI.
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon',
  supabase: {
    auth: { getSession: async () => ({ data: { session: session ? { user: { id: session } } : null } }), refreshSession: async () => { calls.push(['refresh']); return refresh; } },
    functions: { invoke: async (name: string, opts: unknown) => { calls.push([name, opts]); return invoke(); } },
  },
}));
mock.module('../../../src/lib/logger', () => logger);
mock.module('@/lib/logger', () => logger);

const p = await import('./purchases');

const test = (name: string, fn: () => Promise<void>) => it(name, () => {
  sdkUser = 'u1'; session = 'u1'; failLogins = 0; bought = 0;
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
  test('a purchase Apple confirmed still succeeds when the sync fails, as pending', async () => {
    invoke = async () => ({ error: new Error('500') });
    expect(await p.purchasePackage('$rc_annual')).toMatchObject({ success: true, pending: true, customerInfo: { isPro: true } });
  });
  test('verified: false, or a server that sees no entitlement, is not synced', async () => {
    for (const data of [{ success: true, verified: false }, { success: true, verified: true, isPro: false }]) {
      invoke = async () => ({ data, error: null });
      expect(await p.syncSubscriptionToSupabase({ ...state, managementUrl: null })).toBe(false);
      expect(await p.purchasePackage('$rc_annual')).toMatchObject({ success: true, pending: true });
      expect(await p.restorePurchases()).toMatchObject({ success: true, pending: true });
    }
    invoke = async () => ({ data: { success: true, verified: true, isPro: true }, error: null });
    expect(await p.purchasePackage('$rc_annual')).toMatchObject({ success: true, pending: false });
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

describe('identity', () => {
  test('a failed logIn is retried before buying', async () => {
    sdkUser = 'old'; failLogins = 1;
    expect((await p.purchasePackage('$rc_annual')).success).toBe(true);
    expect(calls.filter(c => c[0] === 'logIn')).toEqual([['logIn', 'u1'], ['logIn', 'u1']]);
  });
  test('never buys or restores as the previous user', async () => {
    sdkUser = 'old'; failLogins = 99;
    for (const r of [await p.purchasePackage('$rc_annual'), await p.restorePurchases()]) {
      expect(r.success).toBe(false);
      expect(r.error).toContain("couldn't confirm your account");
    }
    expect(bought).toBe(0);
    expect(calls.some(c => c[0] === 'sync-subscription')).toBe(false);
  });
  test('signed out buys nothing', async () => {
    session = null;
    expect((await p.purchasePackage('$rc_annual')).success).toBe(false);
    expect(bought).toBe(0);
  });
  test('the previous account\'s entitlement is not reported after a failed switch', async () => {
    expect(await p.identify('a')).toBe(true);
    failLogins = 99;
    expect(await p.identify('b')).toBe(false);
    expect(await p.getCustomerInfo()).toBeNull();
    failLogins = 0;
    expect((await p.getCustomerInfo())?.isPro).toBe(true);
    expect(sdkUser).toBe('b');
  });
});
