import { describe, expect, test } from 'bun:test';
import { createSeenStore, needsOnboarding, ONBOARDED_KEY } from './seenStore';

const memory = () => {
  const m = new Map<string, string>();
  return { m, getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); } };
};

describe('seen store', () => {
  test('needs onboarding only when the profile says no and this phone never saw it finish', () => {
    expect(needsOnboarding({ id: 'a', has_onboarded: false }, false)).toBe(true);
    expect(needsOnboarding({ id: 'a', has_onboarded: false }, true)).toBe(false);
    expect(needsOnboarding({ id: 'a', has_onboarded: true }, false)).toBe(false);
    expect(needsOnboarding({ id: 'a', has_onboarded: null }, false)).toBe(false);
  });

  test('records per user, tells listeners, keeps concurrent writes', async () => {
    const s = createSeenStore(memory(), async () => {});
    const told: string[] = [];
    const off = s.onOnboarded(id => told.push(id));
    await Promise.all([s.markOnboardedOnDevice('a'), s.markOnboardedOnDevice('b')]);
    expect(await s.hasOnboardedOnDevice('a')).toBe(true);
    expect(await s.hasOnboardedOnDevice('b')).toBe(true);
    expect(await s.hasOnboardedOnDevice('c')).toBe(false);
    expect(told.sort()).toEqual(['a', 'b']);
    off();
    await s.markOnboardedOnDevice('c');
    expect(told.length).toBe(2);
  });

  test('a failed RPC still remembers the tutorial, and the profile syncs down', async () => {
    const mem = memory();
    const s = createSeenStore(mem, async () => { throw new Error('offline'); });
    await s.markTutorialSeen('app');
    expect(await s.hasSeenTutorial('app')).toBe(true);
    await s.syncSeenFromProfile({ id: 'u', has_onboarded: true, tutorials_seen: ['scorecard'] });
    expect(await s.hasSeenTutorial('scorecard')).toBe(true);
    expect(await s.hasOnboardedOnDevice('u')).toBe(true);
    mem.m.set(ONBOARDED_KEY, 'not json');
    expect(await s.hasOnboardedOnDevice('u')).toBe(false);
  });
});
