import { describe, expect, test } from 'bun:test';
import { AUTH_LIMIT, AUTH_LIMIT_KEY, createAuthLimiter } from './rateLimit';

function setup() {
  const data = new Map<string, string>();
  const clock = { t: 1_000_000 };
  const storage = { getItem: async (k: string) => data.get(k) ?? null, setItem: async (k: string, v: string) => { data.set(k, v); } };
  return { data, clock, storage, limiter: createAuthLimiter(storage, () => clock.t) };
}

describe('sign-in rate limit', () => {
  test('ten attempts, then refused with the wait; the window slides', async () => {
    const { limiter, clock } = setup();
    for (let i = 0; i < AUTH_LIMIT.max; i++) expect(await limiter.check('sign in')).toBeNull();
    expect(await limiter.check('sign in')).toBe('Too many sign in attempts. Please try again in 15 minutes.');
    clock.t += AUTH_LIMIT.windowMs - 30_000;
    expect(await limiter.check('sign up')).toBe('Too many sign up attempts. Please try again in 30 seconds.');
    clock.t += 30_000;
    expect(await limiter.check('sign in')).toBeNull();
  });
  test('survives a restart, and refused attempts do not extend the wait', async () => {
    const { limiter, storage, clock, data } = setup();
    await Promise.all(Array.from({ length: 12 }, () => limiter.check('sign in')));
    expect(JSON.parse(data.get(AUTH_LIMIT_KEY)!)).toHaveLength(AUTH_LIMIT.max);
    expect(await createAuthLimiter(storage, () => clock.t).check('sign in')).not.toBeNull();
  });
  test('broken storage still limits, and junk in it is ignored', async () => {
    const broken = createAuthLimiter({ getItem: async () => { throw new Error('x'); }, setItem: async () => { throw new Error('x'); } });
    for (let i = 0; i < AUTH_LIMIT.max; i++) expect(await broken.check('sign in')).toBeNull();
    expect(await broken.check('sign in')).not.toBeNull();
    const { limiter, data } = setup();
    data.set(AUTH_LIMIT_KEY, 'not json');
    expect(await limiter.check('sign in')).toBeNull();
  });
});
