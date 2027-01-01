import { describe, it, expect, vi } from 'vitest';
import { planRoundWithAI, reportPlanFallback, type InvokePlanRound, type PlanFallback } from './planRoundClient';

const SENTENCE = 'Skins with Jack Thompson and Mike Brooks, $5 a hole';
const FRIENDS = ['Jack Thompson', 'Michael Brooks'];
const PLAN = { players: [], games: [], course: null, unsupported: [] };

/** A clock that advances 250 ms each time it is read. */
function clock() {
  let t = 1_000;
  return () => (t += 250);
}

/** A FunctionsError-shaped object, as supabase-js returns. */
function functionsError(name: string, context?: unknown) {
  return Object.assign(new Error(name === 'FunctionsFetchError' ? 'Failed to send a request to the Edge Function' : 'Edge Function returned a non-2xx status code'), { name, context });
}

describe('planRoundWithAI', () => {
  it('returns the plan and sends only the sentence, friends and capabilities', async () => {
    const invoke = vi.fn(async () => ({ data: { plan: PLAN }, error: null })) as unknown as InvokePlanRound;
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out).toEqual({ plan: PLAN });
    expect(invoke).toHaveBeenCalledWith({ text: SENTENCE, friends: FRIENDS, capabilities: ['teamScoring', 'custom', 'reasons', 'shots'] });
  });

  it('classifies plain phrases from an older server, and keeps reasons from a newer one', async () => {
    const legacy = { ...PLAN, unsupported: ['closest to the pin', 'Rabbit', 'scramble', 'for a beer', 'Zorbo'] };
    const old = await planRoundWithAI(SENTENCE, FRIENDS, { invoke: async () => ({ data: { plan: legacy }, error: null }) });
    expect(old.plan?.unsupported.map(u => u.why)).toEqual(['side_bet', 'game_builder', 'format', 'not_money', 'limit']);
    const current = { ...PLAN, unsupported: [{ said: 'Zorbo', why: 'unknown_game' }, { said: 'x', why: 'nonsense' }, 42] };
    const now = await planRoundWithAI(SENTENCE, FRIENDS, { invoke: async () => ({ data: { plan: current }, error: null }) });
    expect(now.plan?.unsupported).toEqual([{ said: 'Zorbo', why: 'unknown_game' }, { said: 'x', why: 'limit' }]);
  });

  it('falls back on a timeout and says how long it waited', async () => {
    const invoke: InvokePlanRound = () => new Promise(() => {});
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke, timeoutMs: 5, now: clock() });
    expect(out.plan).toBeNull();
    expect(out.fallback).toEqual({ reason: 'timeout', ms: 250 });
  });

  it('falls back on an HTTP error with the status and the server error code', async () => {
    const res = new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 });
    const invoke: InvokePlanRound = async () => ({ data: null, error: functionsError('FunctionsHttpError', res) });
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out.fallback).toMatchObject({ reason: 'http_error', status: 429, serverError: 'rate_limited', errorName: 'FunctionsHttpError' });
  });

  it('never copies free text from an error body', async () => {
    const res = new Response(JSON.stringify({ error: `could not plan "${SENTENCE}"` }), { status: 502 });
    const invoke: InvokePlanRound = async () => ({ data: null, error: functionsError('FunctionsHttpError', res) });
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out.fallback).toMatchObject({ reason: 'http_error', status: 502 });
    expect(out.fallback?.serverError).toBeUndefined();
  });

  it('treats a request that never reached the function as a network failure', async () => {
    const invoke: InvokePlanRound = async () => ({ data: null, error: functionsError('FunctionsFetchError', new TypeError('Failed to fetch')) });
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out.fallback).toMatchObject({ reason: 'network', errorName: 'FunctionsFetchError' });
  });

  it('treats a thrown error as a network failure', async () => {
    const invoke: InvokePlanRound = async () => { throw new TypeError('Load failed'); };
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out.fallback).toMatchObject({ reason: 'network', errorName: 'TypeError', errorMessage: 'Load failed' });
  });

  it('falls back when the answer has no plan', async () => {
    const invoke: InvokePlanRound = async () => ({ data: { unsupported: [] }, error: null });
    const out = await planRoundWithAI(SENTENCE, FRIENDS, { invoke });
    expect(out.fallback).toMatchObject({ reason: 'invalid_response' });
  });
});

describe('reportPlanFallback', () => {
  const fallback: PlanFallback = { reason: 'http_error', ms: 812, status: 502, serverError: 'model_error', errorName: 'FunctionsHttpError', errorMessage: 'Edge Function returned a non-2xx status code' };

  function deps(online = true) {
    return { log: { error: vi.fn(), warn: vi.fn() }, track: vi.fn(), isOnline: () => online };
  }

  it('logs an error (Sentry in production) and sends ai_round_fallback with the reason', () => {
    const d = deps();
    reportPlanFallback(fallback, d);

    expect(d.log.error).toHaveBeenCalledTimes(1);
    const [message, err, opts] = d.log.error.mock.calls[0];
    expect(message).toContain('http_error');
    expect(message).toContain('502');
    expect(err).toBeInstanceOf(Error);
    expect(opts.data).toMatchObject({ reason: 'http_error', ms: 812, status: 502, server_error: 'model_error', offline: false });

    expect(d.track).toHaveBeenCalledWith('ai_round_fallback', expect.objectContaining({ reason: 'http_error', ms: 812, status: 502 }));
  });

  it('reports a timeout as an error', () => {
    const d = deps();
    reportPlanFallback({ reason: 'timeout', ms: 15_000 }, d);
    expect(d.log.error).toHaveBeenCalledTimes(1);
    expect(d.track).toHaveBeenCalledWith('ai_round_fallback', { reason: 'timeout', ms: 15_000, offline: false });
  });

  it('only leaves a breadcrumb when the phone is offline (expected, not a bug)', () => {
    const d = deps(false);
    reportPlanFallback({ reason: 'network', ms: 30 }, d);
    expect(d.log.error).not.toHaveBeenCalled();
    expect(d.log.warn).toHaveBeenCalledTimes(1);
    expect(d.track).toHaveBeenCalledWith('ai_round_fallback', expect.objectContaining({ reason: 'network', offline: true }));
  });

  it("never includes the golfer's sentence or friends' names", () => {
    const d = deps();
    reportPlanFallback(fallback, d);
    const sent = JSON.stringify([d.log.error.mock.calls, d.track.mock.calls]);
    for (const secret of ['Jack', 'Thompson', 'Brooks', 'Skins with']) expect(sent).not.toContain(secret);
  });
});
