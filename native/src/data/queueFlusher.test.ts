/** Wave 9 review bugs: concurrent flushes, permanent failures, 42501 without a session, app-wide replay. */
import { describe, expect, it, mock } from 'bun:test';

const disk = new Map<string, string>();
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => { await Promise.resolve(); disk.set(k, v); },
    removeItem: async (k: string) => { disk.delete(k); },
    getAllKeys: async () => [...disk.keys()],
  },
}));

const { addToQueue, readQueue, removeFromQueue } = await import('./storage');
const { replayQueue, classifyFailure } = await import('./scoreQueue');
const { flushRound, flushAllRounds } = await import('./queueFlusher');
const { pendingFinishMessage } = await import('./finishRound');
type Q = import('./scoreQueue').QueuedScore;

const q = (playerId: string, holeNumber: number, strokes: number | null, at: number, roundId = 'r1'): Q =>
  ({ roundId, playerId, holeNumber, strokes, at });
const err = (code?: string, status?: number) => Object.assign(new Error('x'), { code, status });
const test = (name: string, fn: () => Promise<void>) => it(name, () => { disk.clear(); return fn(); });

describe('classifyFailure', () => {
  it('retries network, timeouts, rate limits and 5xx; drops constraint/data errors', () => {
    expect(classifyFailure(new Error('Network request failed'))).toBe('retry');
    expect(classifyFailure(err(undefined, 408))).toBe('retry');
    expect(classifyFailure(err(undefined, 429))).toBe('retry');
    expect(classifyFailure(err(undefined, 503))).toBe('retry');
    expect(classifyFailure(err('23503'))).toBe('drop');
    expect(classifyFailure(err('22P02'))).toBe('drop');
    expect(classifyFailure(err(undefined, 400))).toBe('drop');
    expect(classifyFailure(err('42501'))).toBe('rls');
  });
});

describe('replayQueue', () => {
  test('a permanently failing entry is dropped (and reported) and the rest still send', async () => {
    await addToQueue(q('a', 1, 4, 1)); await addToQueue(q('b', 1, 5, 2));
    const sent: string[] = []; const dropped: string[] = [];
    const res = await replayQueue(await readQueue('r1'), async e => { if (e.playerId === 'a') throw err('23503'); sent.push(e.playerId); },
      removeFromQueue, { onDrop: e => dropped.push(e.playerId) });
    expect(res.stopped).toBe(false);
    expect(sent).toEqual(['b']); expect(dropped).toEqual(['a']);
    expect(await readQueue('r1')).toEqual([]);
  });
  test('42501 with no signed-in user keeps the score and stops', async () => {
    await addToQueue(q('a', 1, 4, 1)); await addToQueue(q('b', 1, 5, 2));
    const dropped: string[] = [];
    const res = await replayQueue(await readQueue('r1'), async () => { throw err('42501'); }, removeFromQueue,
      { hasUser: async () => false, onDrop: e => dropped.push(e.playerId) });
    expect(res.stopped).toBe(true); expect(dropped).toEqual([]);
    expect((await readQueue('r1')).length).toBe(2);
  });
  test('42501 with a signed-in user is dropped and logged', async () => {
    await addToQueue(q('a', 1, 4, 1));
    const dropped: string[] = [];
    await replayQueue(await readQueue('r1'), async () => { throw err('42501'); }, removeFromQueue,
      { hasUser: async () => true, onDrop: e => dropped.push(e.playerId) });
    expect(dropped).toEqual(['a']); expect(await readQueue('r1')).toEqual([]);
  });
});

describe('flushRound', () => {
  test('a score queued while a flush is in flight is sent by that same flush', async () => {
    await addToQueue(q('a', 1, 4, 1));
    const sent: string[] = [];
    let release!: () => void; const gate = new Promise<void>(r => { release = r; });
    const deps = { send: async (e: Q) => { if (e.playerId === 'a') await gate; sent.push(e.playerId); } };
    const first = flushRound('r1', deps);
    await new Promise(r => setTimeout(r, 5));
    await addToQueue(q('b', 2, 5, 2));
    const second = flushRound('r1', deps); // joins the running flush
    release();
    await Promise.all([first, second]);
    expect(sent).toEqual(['a', 'b']);
    expect(await readQueue('r1')).toEqual([]);
  });
  test('stops on a network failure and leaves the queue for Finish round to refuse', async () => {
    await addToQueue(q('a', 1, 4, 1)); await addToQueue(q('b', 1, 4, 2));
    let tries = 0;
    await flushRound('r1', { send: async () => { tries++; throw new Error('offline'); } });
    expect(tries).toBe(1);
    const left = (await readQueue('r1')).length;
    expect(left).toBe(2);
    expect(pendingFinishMessage(left)).toBe('2 scores still saving. Check your signal and try again.');
    expect(pendingFinishMessage(1)).toStartWith('1 score still');
  });
});

describe('flushAllRounds', () => {
  test('replays every round on the phone, not just the open one', async () => {
    await addToQueue(q('a', 1, 4, 1, 'r1')); await addToQueue(q('b', 3, 6, 2, 'r2'));
    disk.set('unrelated', 'x');
    const sent: string[] = [];
    await flushAllRounds({ send: async e => { sent.push(e.roundId); } });
    expect(sent.sort()).toEqual(['r1', 'r2']);
    expect(await readQueue('r1')).toEqual([]); expect(await readQueue('r2')).toEqual([]);
  });
  test('shares the per-round lock with the round screen: no double send', async () => {
    await addToQueue(q('a', 1, 4, 1));
    let sends = 0;
    const deps = { send: async () => { sends++; await new Promise(r => setTimeout(r, 5)); } };
    await Promise.all([flushRound('r1', deps), flushAllRounds(deps)]);
    expect(sends).toBe(1);
  });
});

import { classifyFailure as classifyCode } from './scoreQueue';
describe('classifyFailure by code (no HTTP status)', () => {
  it('drops permanent PostgREST and SQL errors, retries auth ones', () => {
    expect(classifyCode({ code: 'PGRST204' })).toBe('drop');
    expect(classifyCode({ code: '42703' })).toBe('drop');
    expect(classifyCode({ code: 'PGRST301' })).toBe('retry');
    expect(classifyCode({ message: 'Failed to fetch' })).toBe('retry');
    expect(classifyCode({ code: '42501' })).toBe('rls');
  });
});
