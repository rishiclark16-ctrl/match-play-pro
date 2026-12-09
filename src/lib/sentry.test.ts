import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  __setSentryForTests,
  addBreadcrumb,
  captureException,
  captureMessage,
  loadSentry,
  pendingSentryCalls,
  setSentryUser,
  setTag,
  withSpan,
} from './sentry';
import { logger } from './logger';

type SentrySdk = typeof import('./sentrySdk');

/** A stand-in for lib/sentrySdk.ts that records every call in order. */
function fakeSdk() {
  const calls: Array<[string, ...unknown[]]> = [];
  const rec = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args]);
  };
  const sdk = {
    startSentry: rec('startSentry'),
    captureException: rec('captureException'),
    captureMessage: rec('captureMessage'),
    addBreadcrumb: rec('addBreadcrumb'),
    setUser: rec('setUser'),
    setTag: rec('setTag'),
    startSpan: (opts: unknown, fn: () => unknown) => {
      calls.push(['startSpan', opts]);
      return fn();
    },
  };
  return { sdk: sdk as unknown as SentrySdk, calls };
}

/** Let queued microtasks (the dynamic-import promise chain) run. */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('sentry facade: nothing is lost before the SDK loads', () => {
  let fake: ReturnType<typeof fakeSdk>;
  let loadCount: number;
  let release: (() => void) | null;

  beforeEach(() => {
    fake = fakeSdk();
    release = null;
    // The SDK "chunk" arrives only when the test calls release().
    loadCount = 0;
    __setSentryForTests({
      reset: true,
      loader: () => {
        loadCount++;
        return new Promise<SentrySdk>((resolve) => {
          release = () => resolve(fake.sdk);
        });
      },
      replayLoader: null,
      enabled: true,
    });
  });

  afterEach(() => {
    __setSentryForTests({ reset: true, enabled: false });
  });

  it('queues breadcrumbs, user and tags, and replays them in order after load', async () => {
    addBreadcrumb('nav', 'opened home', { a: 1 });
    setSentryUser({ id: 'u1', email: 'x@y.z' });
    setTag('route', '/');

    expect(fake.calls).toEqual([]);
    expect(pendingSentryCalls()).toBe(3);

    const pending = loadSentry();
    release?.();
    await pending;

    expect(fake.calls.map((c) => c[0])).toEqual([
      'startSentry',
      'addBreadcrumb',
      'setUser',
      'setTag',
    ]);
    expect(fake.calls[2][1]).toEqual({ id: 'u1', email: 'x@y.z' });
    expect(pendingSentryCalls()).toBe(0);
  });

  it('keeps the time a breadcrumb happened, not the time it was flushed', async () => {
    const before = Date.now() / 1000;
    addBreadcrumb('nav', 'early');
    const after = Date.now() / 1000;

    const pending = loadSentry();
    release?.();
    await pending;

    const crumb = fake.calls.find((c) => c[0] === 'addBreadcrumb')?.[1] as { timestamp: number };
    expect(crumb.timestamp).toBeGreaterThanOrEqual(before);
    expect(crumb.timestamp).toBeLessThanOrEqual(after);
  });

  it('captureException before load starts loading at once and is reported once loaded', async () => {
    const err = new Error('boom');
    captureException(err, { where: 'test' });

    // An error doesn't wait for the idle slot.
    expect(loadCount).toBe(1);
    expect(fake.calls).toEqual([]);

    release?.();
    await flush();

    expect(fake.calls).toContainEqual(['captureException', err, { extra: { where: 'test' } }]);
  });

  it('error-level messages also load straight away; info messages wait', async () => {
    captureMessage('just info', 'info');
    expect(loadCount).toBe(0);

    captureMessage('bad', 'error');
    expect(loadCount).toBe(1);

    release?.();
    await flush();

    expect(fake.calls.filter((c) => c[0] === 'captureMessage')).toEqual([
      ['captureMessage', 'just info', 'info'],
      ['captureMessage', 'bad', 'error'],
    ]);
  });

  it('reports an uncaught error from before load', async () => {
    const err = new Error('early crash');
    window.dispatchEvent(new window.ErrorEvent('error', { error: err, message: err.message }));

    expect(loadCount).toBe(1);
    release?.();
    await flush();

    const reported = fake.calls.find((c) => c[0] === 'captureException');
    expect(reported?.[1]).toBe(err);
  });

  it('reports an unhandled promise rejection from before load', async () => {
    const reason = new Error('rejected early');
    const event = new window.Event('unhandledrejection') as Event & { reason?: unknown };
    event.reason = reason;
    window.dispatchEvent(event);

    release?.();
    await flush();

    const reported = fake.calls.find((c) => c[0] === 'captureException');
    expect(reported?.[1]).toBe(reason);
    expect((reported?.[2] as { extra: Record<string, unknown> }).extra.unhandledRejection).toBe(true);
  });

  it('stops its own error listener once the SDK (with its own handlers) is live', async () => {
    const pending = loadSentry();
    release?.();
    await pending;

    window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('late'), message: 'late' }));
    expect(fake.calls.filter((c) => c[0] === 'captureException')).toEqual([]);
  });

  it('calls after load go straight to the SDK', async () => {
    const pending = loadSentry();
    release?.();
    await pending;

    const err = new Error('later');
    captureException(err);
    expect(fake.calls).toContainEqual(['captureException', err, { extra: undefined }]);
    expect(pendingSentryCalls()).toBe(0);
  });

  it('logger breadcrumbs from before load are delivered after load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger.warn('slow network', { data: { ms: 900 } });
    logger.error('save failed', new Error('nope'));
    warn.mockRestore();
    error.mockRestore();

    const pending = loadSentry();
    release?.();
    await pending;

    const crumbs = fake.calls
      .filter((c) => c[0] === 'addBreadcrumb')
      .map((c) => (c[1] as { message: string }).message);
    expect(crumbs).toEqual(['slow network', 'save failed']);
  });

  it('withSpan runs the operation untraced before load and traced after', async () => {
    await expect(withSpan('a', 'op', async () => 1)).resolves.toBe(1);
    expect(fake.calls).toEqual([]);

    const pending = loadSentry();
    release?.();
    await pending;

    await expect(withSpan('b', 'op', async () => 2)).resolves.toBe(2);
    expect(fake.calls).toContainEqual(['startSpan', { name: 'b', op: 'op' }]);
  });

  it('drops the oldest calls beyond the cap instead of growing forever', () => {
    for (let i = 0; i < 150; i++) addBreadcrumb('n', `c${i}`);
    expect(pendingSentryCalls()).toBe(100);
  });

  it('gives up after three failed loads and clears the queue', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('chunk failed')));
    __setSentryForTests({ reset: true, loader: failing, enabled: true });

    addBreadcrumb('n', 'queued');
    await loadSentry();
    await loadSentry();
    expect(pendingSentryCalls()).toBe(1);
    await loadSentry();

    expect(failing).toHaveBeenCalledTimes(3);
    expect(pendingSentryCalls()).toBe(0);
    // Disabled for this launch: further calls are no-ops, not queued.
    captureException(new Error('after giving up'));
    expect(pendingSentryCalls()).toBe(0);
    expect(failing).toHaveBeenCalledTimes(3);
  });

  it('does nothing at all when Sentry is off (no DSN)', () => {
    __setSentryForTests({ reset: true, enabled: false });
    captureException(new Error('x'));
    addBreadcrumb('n', 'm');
    expect(pendingSentryCalls()).toBe(0);
    expect(loadCount).toBe(0);
  });
});
