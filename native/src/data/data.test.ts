import { describe, it, expect } from 'bun:test';
import { enqueue, latestPerHole, removeSent, withPending, applyScore, applyRealtime, canScoreFor } from './scoreQueue';
import { buildRoundSummaries } from './roundSummary';
import { finishRoundOnServer, NOT_SCOREKEEPER_MESSAGE } from './finishRound';
import { makeAuthTimeoutFetch, authErrorMessage } from './authTimeout';

const q = (p: string, h: number, s: number | null, at: number, r = 'r1') => ({ roundId: r, playerId: p, holeNumber: h, strokes: s, at });

describe('score queue', () => {
  it('keeps only the latest per player+hole', () => {
    let x = enqueue([], q('a', 1, 4, 1));
    x = enqueue(x, q('a', 1, 5, 2));
    x = enqueue(x, q('a', 1, 3, 0)); // older, ignored
    x = enqueue(x, q('b', 1, 6, 3));
    expect(x).toEqual([q('a', 1, 5, 2), q('b', 1, 6, 3)]);
    expect(latestPerHole([q('a', 1, 4, 1), q('a', 1, 5, 2)])).toEqual([q('a', 1, 5, 2)]);
  });
  it('removeSent keeps a newer entry', () => {
    expect(removeSent([q('a', 1, 5, 2)], q('a', 1, 4, 1))).toHaveLength(1);
    expect(removeSent([q('a', 1, 5, 2)], q('a', 1, 5, 2))).toHaveLength(0);
  });
  it('pending overrides server scores, clears remove them, other rounds ignored', () => {
    const server = [
      { id: 's1', roundId: 'r1', playerId: 'a', holeNumber: 1, strokes: 4 },
      { id: 's2', roundId: 'r1', playerId: 'b', holeNumber: 1, strokes: 5 },
    ];
    const out = withPending('r1', server, [q('a', 1, 6, 1), q('b', 1, null, 1), q('c', 1, 2, 1, 'r2')]);
    expect(out.map(s => [s.playerId, s.strokes])).toEqual([['a', 6]]);
  });
  it('applyScore and applyRealtime', () => {
    let s = applyScore([], 'r1', 'a', 1, 4);
    s = applyScore(s, 'r1', 'a', 1, 5);
    expect(s).toHaveLength(1); expect(s[0].strokes).toBe(5);
    s = applyRealtime(s, 'UPDATE', { id: 'x', roundId: 'r1', playerId: 'a', holeNumber: 1, strokes: 3 });
    expect(s[0]).toMatchObject({ id: 'x', strokes: 3 });
    expect(applyRealtime(s, 'DELETE', { id: 'x' })).toHaveLength(0);
    expect(applyScore(s, 'r1', 'a', 1, null)).toHaveLength(0);
  });
  it('canScore: creator, seat 0, scorekeeper', () => {
    const players = [{ profileId: 'u0', orderIndex: 0 }, { profileId: 'u1', orderIndex: 1 }];
    expect(canScoreFor('u0', null, [], players)).toBe(true);
    expect(canScoreFor('c', 'c', [], players)).toBe(true);
    expect(canScoreFor('u1', null, ['u1'], players)).toBe(true);
    expect(canScoreFor('u1', null, [], players)).toBe(false);
    expect(canScoreFor(null, null, [], players)).toBe(false);
  });
});

describe('round summaries', () => {
  it('live first, newest first, thru = highest hole, no ghosts, deduped', () => {
    const rounds = [
      { id: 'old', course_name: 'A', status: 'complete', created_at: '2026-12-01', holes: 18 },
      { id: 'live', course_name: 'B', status: 'active', created_at: '2026-11-01', holes: 9 },
      { id: 'new', course_name: 'C', status: 'complete', created_at: '2026-12-10', holes: 18 },
      { id: 'live', course_name: 'B', status: 'active', created_at: '2026-11-01', holes: 9 },
    ];
    const players = [
      { round_id: 'live', name: 'Sam', order_index: 1 }, { round_id: 'live', name: 'Jo', order_index: 0 },
      { round_id: 'live', name: 'Ghost', order_index: 2, is_ghost: true },
    ];
    const scores = [{ round_id: 'live', hole_number: 3 }, { round_id: 'live', hole_number: 7 }];
    const out = buildRoundSummaries(rounds, players, scores);
    expect(out.map(r => r.id)).toEqual(['live', 'new', 'old']);
    expect(out[0]).toMatchObject({ playerNames: ['Jo', 'Sam'], thru: 7, holes: 9 });
  });
});

describe('auth timeout', () => {
  it('aborts slow auth requests, leaves others alone', async () => {
    const slow = ((_: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new Error('aborted')));
    })) as typeof fetch;
    await expect(makeAuthTimeoutFetch(slow, 10)('https://x/auth/v1/token')).rejects.toThrow('aborted');
    const ok = (async () => new Response('ok')) as unknown as typeof fetch;
    expect(await (await makeAuthTimeoutFetch(ok, 10)('https://x/rest/v1/rounds')).text()).toBe('ok');
    expect(authErrorMessage(new Error('aborted'))).toContain("Can't reach");
  });
});

describe('finishRoundOnServer', () => {
  const client = (rpcErr: { code?: string; message?: string } | null, rows: { id: string }[] | null = []) => ({
    rpc: async () => ({ error: rpcErr }),
    from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: rows, error: null }) }) }) }),
  });
  it('rpc ok', async () => { expect(await finishRoundOnServer(client(null), 'r')).toEqual({ ok: true }); });
  it('42501 = not scorekeeper', async () => {
    expect(await finishRoundOnServer(client({ code: '42501' }), 'r')).toEqual({ ok: false, message: NOT_SCOREKEEPER_MESSAGE });
  });
  it('missing function falls back; zero rows = refused', async () => {
    expect(await finishRoundOnServer(client({ code: 'PGRST202' }, []), 'r')).toEqual({ ok: false, message: NOT_SCOREKEEPER_MESSAGE });
    expect(await finishRoundOnServer(client({ code: 'PGRST202' }, [{ id: 'r' }]), 'r')).toEqual({ ok: true });
  });
});
