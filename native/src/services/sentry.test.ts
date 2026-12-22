import { describe, it, expect } from 'bun:test';
import {
  initSentry, captureException, captureMessage, addBreadcrumb, setSentryUser, wrapRoot, scrubEvent,
  __resetSentryForTests, type SentrySdk,
} from './sentry';

function fake() {
  const calls: unknown[][] = [];
  const rec = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); };
  const sdk = {
    init: rec('init'), captureException: rec('captureException'), captureMessage: rec('captureMessage'),
    addBreadcrumb: rec('addBreadcrumb'), setUser: rec('setUser'), wrap: (c: never) => c,
  } as unknown as SentrySdk;
  return { sdk, calls };
}

describe('native sentry', () => {
  it('does nothing without a DSN, and never loads the SDK', () => {
    __resetSentryForTests();
    let loaded = false;
    expect(initSentry('', () => { loaded = true; return fake().sdk; })).toBe(false);
    captureException(new Error('x'));
    captureMessage('x');
    addBreadcrumb('a', 'b');
    setSentryUser('u1');
    const Root = () => null;
    expect(wrapRoot(Root)).toBe(Root);
    expect(loaded).toBe(false);
  });

  it('inits once with a DSN and sends the user id only', () => {
    __resetSentryForTests();
    const { sdk, calls } = fake();
    expect(initSentry('https://k@o.ingest.sentry.io/1', () => sdk, true)).toBe(true);
    initSentry('https://k@o.ingest.sentry.io/1', () => sdk, true);
    setSentryUser('u1');
    expect(calls.filter(c => c[0] === 'init').length).toBe(1);
    expect(calls[calls.length - 1]).toEqual(['setUser', { id: 'u1' }]);
    __resetSentryForTests();
  });

  it('scrubs emails and drops stale-session edge function errors', () => {
    expect(scrubEvent({ message: 'for sam@example.com' })?.message).toBe('for [EMAIL]');
    expect(scrubEvent({ exception: { values: [{ value: 'bad a@b.co' }] } })?.exception?.values?.[0].value).toBe('bad [EMAIL]');
    expect(scrubEvent({ exception: { values: [{ value: 'Edge Function returned a non-2xx status code' }] } })).toBe(null);
  });
});
