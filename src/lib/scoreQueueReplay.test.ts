import { describe, it, expect } from 'vitest';
import { classifyFailure, replayScoreQueue, singleFlight, type QueuedScoreEntry } from './scoreQueueReplay';

const q = (id: string, playerId: string, hole: number, ts: number, roundId = 'r1'): QueuedScoreEntry =>
  ({ id, roundId, playerId, holeNumber: hole, strokes: 4, timestamp: ts });

function harness(entries: QueuedScoreEntry[], fail: Record<string, unknown> = {}, signedIn = true) {
  const done: string[] = [], sent: string[] = [], dropped: string[] = [];
  return {
    done, sent, dropped,
    deps: {
      load: async () => entries,
      send: async (e: QueuedScoreEntry) => { if (fail[e.id]) throw fail[e.id]; sent.push(e.id); },
      done: async (e: QueuedScoreEntry) => { done.push(e.id); },
      hasUser: async () => signedIn,
      onDrop: (e: QueuedScoreEntry) => { dropped.push(e.id); },
    },
  };
}

describe('classifyFailure', () => {
  it('sorts errors like the native app', () => {
    expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('retry');
    for (const status of [401, 408, 429, 500, 503]) expect(classifyFailure({ status })).toBe('retry');
    expect(classifyFailure({ status: 400 })).toBe('drop');
    expect(classifyFailure({ status: 404 })).toBe('drop');
    expect(classifyFailure({ code: '23503' })).toBe('drop');
    expect(classifyFailure({ code: '22P02' })).toBe('drop');
    expect(classifyFailure({ code: '42501', status: 403 })).toBe('rls');
  });
});

describe('replayScoreQueue', () => {
  it('sends every round, latest per hole, and marks superseded entries done', async () => {
    const h = harness([q('a', 'p1', 1, 1), q('b', 'p1', 1, 2), q('c', 'p2', 3, 3, 'r2')]);
    const r = await replayScoreQueue(h.deps);
    expect(h.sent).toEqual(['b', 'c']);
    expect(h.done.sort()).toEqual(['a', 'b', 'c']);
    expect(r).toEqual({ sent: 2, dropped: 0, stopped: false });
  });
  it('drops a permanent failure and carries on', async () => {
    const h = harness([q('a', 'p1', 1, 1), q('b', 'p2', 1, 2)], { a: { code: '23503' } });
    const r = await replayScoreQueue(h.deps);
    expect(h.dropped).toEqual(['a']);
    expect(h.sent).toEqual(['b']);
    expect(r.dropped).toBe(1);
  });
  it('stops on a retryable failure and keeps the rest', async () => {
    const h = harness([q('a', 'p1', 1, 1), q('b', 'p2', 1, 2)], { a: { status: 503 } });
    const r = await replayScoreQueue(h.deps);
    expect(r.stopped).toBe(true);
    expect(h.done).toEqual([]);
  });
  it('drops 42501 only with a signed-in user', async () => {
    const err = { code: '42501' };
    const out = harness([q('a', 'p1', 1, 1)], { a: err }, false);
    expect((await replayScoreQueue(out.deps)).stopped).toBe(true);
    const inn = harness([q('a', 'p1', 1, 1)], { a: err }, true);
    await replayScoreQueue(inn.deps);
    expect(inn.dropped).toEqual(['a']);
  });
});

describe('singleFlight', () => {
  it('never runs two at once and reruns once for calls made meanwhile', async () => {
    let running = 0, max = 0, runs = 0;
    let release!: () => void;
    const f = singleFlight(async () => {
      running++; max = Math.max(max, running); runs++;
      if (runs === 1) await new Promise<void>(r => { release = r; });
      running--;
      return runs;
    });
    const p1 = f(); const p2 = f(); const p3 = f();
    release();
    await Promise.all([p1, p2, p3]);
    expect(max).toBe(1);
    expect(runs).toBe(2);
  });
});
