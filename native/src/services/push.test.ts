/** Device token upsert on sign-in and removal on sign-out (same table and conflict key as the web). */
import { describe, expect, it, mock } from 'bun:test';

const disk = new Map<string, string>();
const Platform = { OS: 'ios' };
let permission = { status: 'granted', canAskAgain: true };
let requested = 'granted';
let deviceToken: unknown = 'apns-1';
let dbError: { message: string } | null = null;
const writes: unknown[][] = [];

mock.module('react-native', () => ({ Platform }));
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => { disk.set(k, v); },
    removeItem: async (k: string) => { disk.delete(k); },
  },
}));
mock.module('expo-notifications', () => ({
  setNotificationHandler: () => {},
  getPermissionsAsync: async () => permission,
  requestPermissionsAsync: async () => ({ status: requested }),
  getDevicePushTokenAsync: async () => ({ data: deviceToken }),
}));
mock.module('../supabase', () => ({
  // Every export of ../supabase: bun shares module mocks across test files on CI.
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon',
  supabase: {
    from: (table: string) => ({
      upsert: async (row: unknown, opts: unknown) => { writes.push([table, 'upsert', row, opts]); return { error: dbError }; },
      delete: () => ({ eq: async (col: string, v: string) => { writes.push([table, 'delete', col, v]); return { error: dbError }; } }),
    }),
  },
}));

const push = await import('./push');

const test = (name: string, fn: () => Promise<void>) => it(name, () => {
  disk.clear(); writes.length = 0; dbError = null; deviceToken = 'apns-1'; requested = 'granted'; Platform.OS = 'ios';
  permission = { status: 'granted', canAskAgain: true };
  return fn();
});

describe('device token', () => {
  test('is upserted on the token, so a phone that changes account moves with it', async () => {
    expect(await push.registerDeviceToken('u1')).toEqual({ success: true });
    await push.registerDeviceToken('u2');
    expect(writes[0].slice(0, 2)).toEqual(['device_tokens', 'upsert']);
    expect(writes[0][2]).toMatchObject({ profile_id: 'u1', token: 'apns-1', platform: 'ios' });
    expect(writes[1][2]).toMatchObject({ profile_id: 'u2', token: 'apns-1' });
    expect(writes[1][3]).toEqual({ onConflict: 'token' });
  });
  test('no token or a refused write is reported, and nothing is remembered', async () => {
    deviceToken = '';
    expect((await push.registerDeviceToken('u1')).success).toBe(false);
    deviceToken = 'apns-1';
    dbError = { message: 'rls' };
    expect(await push.registerDeviceToken('u1')).toEqual({ success: false, error: 'rls' });
    expect(disk.size).toBe(0);
  });
  test('sign-out removes this phone\'s token once', async () => {
    await push.registerDeviceToken('u1');
    writes.length = 0;
    expect(await push.unregisterDeviceToken()).toEqual({ success: true });
    await push.unregisterDeviceToken();
    expect(writes).toEqual([['device_tokens', 'delete', 'token', 'apns-1']]);
  });
  test('a failed removal is reported, never thrown', async () => {
    await push.registerDeviceToken('u1');
    dbError = { message: 'offline' };
    expect(await push.unregisterDeviceToken()).toEqual({ success: false, error: 'offline' });
  });
  test('sign-in refreshes only when already allowed', async () => {
    permission = { status: 'undetermined', canAskAgain: true };
    await push.refreshPushRegistration('u1');
    expect(writes).toHaveLength(0);
    permission = { status: 'granted', canAskAgain: true };
    await push.refreshPushRegistration('u1');
    expect(writes).toHaveLength(1);
  });
  test('a "no" holds the prompt back for 30 days', async () => {
    permission = { status: 'undetermined', canAskAgain: true };
    expect(await push.shouldPromptForPush()).toBe(true);
    requested = 'denied';
    expect((await push.requestPushPermission('u1')).success).toBe(false);
    expect(writes).toHaveLength(0);
    expect(await push.shouldPromptForPush()).toBe(false);
    for (const k of disk.keys()) disk.set(k, String(Date.now() - 31 * 864e5));
    expect(await push.shouldPromptForPush()).toBe(true);
  });
  test('Android registers nothing and asks nothing until send-push speaks FCM', async () => {
    Platform.OS = 'android';
    expect(push.ANDROID_PUSH_READY).toBe(false);
    expect(push.pushSupported()).toBe(false);
    expect((await push.registerDeviceToken('u1')).success).toBe(false);
    expect((await push.requestPushPermission('u1')).success).toBe(false);
    await push.refreshPushRegistration('u1');
    expect(await push.shouldPromptForPush()).toBe(false);
    expect(writes).toHaveLength(0);
  });
  test('does nothing on other platforms', async () => {
    Platform.OS = 'web';
    expect((await push.registerDeviceToken('u1')).success).toBe(false);
    expect((await push.requestPushPermission('u1')).success).toBe(false);
    expect(writes).toHaveLength(0);
  });
});
