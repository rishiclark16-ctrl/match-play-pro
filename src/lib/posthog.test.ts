import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type PostHogSdk = typeof import('./posthogSdk');

// Other test files stub '@/lib/posthog' with vi.mock, and under bun those
// stubs leak into later files in the same process. The query string loads a
// separate, real copy of the module so this file always tests the real facade.
const realPath = './posthog.ts?real';
const posthogFacade = (await import(/* @vite-ignore */ realPath)) as typeof import('./posthog');

const {
  __setPostHogForTests,
  capture,
  getFeatureFlag,
  identifyUser,
  isFeatureEnabled,
  loadPostHog,
  pendingPostHogCalls,
  registerSuperProperties,
  resetUser,
} = posthogFacade;

/** A stand-in for posthog-js that records every call in order. */
function fakeClient() {
  const calls: Array<[string, ...unknown[]]> = [];
  const rec = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args]);
  };
  const client = {
    capture: rec('capture'),
    identify: rec('identify'),
    reset: rec('reset'),
    register: rec('register'),
    isFeatureEnabled: (flag: string) => flag === 'on',
    getFeatureFlag: (flag: string) => (flag === 'variant' ? 'b' : undefined),
  };
  return { client, calls };
}

describe('posthog facade: events before the SDK loads are delivered', () => {
  let fake: ReturnType<typeof fakeClient>;
  let startPostHog: ReturnType<typeof vi.fn>;
  let release: (() => void) | null;

  beforeEach(() => {
    fake = fakeClient();
    release = null;
    startPostHog = vi.fn(() => fake.client);
    const mod = { startPostHog } as unknown as PostHogSdk;
    __setPostHogForTests({
      reset: true,
      enabled: true,
      loader: () =>
        new Promise<PostHogSdk>((resolve) => {
          release = () => resolve(mod);
        }),
    });
  });

  afterEach(() => {
    __setPostHogForTests({ reset: true, enabled: false });
  });

  it('capture called before load is delivered after load, with its original time', async () => {
    const before = Date.now();
    capture('app_opened', { cold: true });
    const after = Date.now();
    expect(fake.calls).toEqual([]);
    expect(pendingPostHogCalls()).toBe(1);

    const pending = loadPostHog();
    release?.();
    await pending;

    expect(startPostHog).toHaveBeenCalledTimes(1);
    expect(fake.calls).toHaveLength(1);
    const [name, event, props, options] = fake.calls[0];
    expect(name).toBe('capture');
    expect(event).toBe('app_opened');
    expect(props).toEqual({ cold: true });
    const ts = (options as { timestamp: Date }).timestamp.getTime();
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
    expect(pendingPostHogCalls()).toBe(0);
  });

  it('identify, events and reset keep their order across the load', async () => {
    identifyUser('user-1', { plan: 'pro' });
    capture('round_started');
    registerSuperProperties({ theme: 'light' });
    resetUser();

    const pending = loadPostHog();
    release?.();
    await pending;

    expect(fake.calls.map((c) => c[0])).toEqual(['identify', 'capture', 'register', 'reset']);
    expect(fake.calls[0]).toEqual(['identify', 'user-1', { plan: 'pro' }]);
  });

  it('calls after load go straight to the SDK', async () => {
    const pending = loadPostHog();
    release?.();
    await pending;

    capture('late', { x: 1 });
    identifyUser('user-2');
    expect(fake.calls).toEqual([
      ['capture', 'late', { x: 1 }],
      ['identify', 'user-2', undefined],
    ]);
  });

  it('feature flags read as off until loaded, then from the SDK', async () => {
    expect(isFeatureEnabled('on')).toBe(false);
    expect(getFeatureFlag('variant')).toBeUndefined();

    const pending = loadPostHog();
    release?.();
    await pending;

    expect(isFeatureEnabled('on')).toBe(true);
    expect(getFeatureFlag('variant')).toBe('b');
  });

  it('only loads the SDK once however often it is asked', async () => {
    const a = loadPostHog();
    const b = loadPostHog();
    release?.();
    await Promise.all([a, b]);
    await loadPostHog();
    expect(startPostHog).toHaveBeenCalledTimes(1);
  });

  it('drops the oldest events beyond the cap instead of growing forever', () => {
    for (let i = 0; i < 250; i++) capture(`e${i}`);
    expect(pendingPostHogCalls()).toBe(200);
  });

  it('gives up after three failed loads and stops queueing', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('chunk failed')));
    __setPostHogForTests({ reset: true, enabled: true, loader: failing });

    capture('queued');
    await loadPostHog();
    await loadPostHog();
    expect(pendingPostHogCalls()).toBe(1);
    await loadPostHog();

    expect(failing).toHaveBeenCalledTimes(3);
    expect(pendingPostHogCalls()).toBe(0);
    capture('after giving up');
    expect(pendingPostHogCalls()).toBe(0);
  });

  it('does nothing when analytics is off', () => {
    __setPostHogForTests({ reset: true, enabled: false });
    capture('x');
    identifyUser('u');
    resetUser();
    expect(pendingPostHogCalls()).toBe(0);
  });
});
