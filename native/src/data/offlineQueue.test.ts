/** The offline score queue end to end: AsyncStorage (in memory) + the replay used by useRound. */
import { describe, expect, it, mock } from 'bun:test';

const disk = new Map<string, string>();
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => { await Promise.resolve(); disk.set(k, v); },
    removeItem: async (k: string) => { disk.delete(k); },
  },
}));

const { addToQueue, readQueue, removeFromQueue, readCache, writeCache } = await import('./storage');
const { replayQueue, queueKey, withPending } = await import('./scoreQueue');
type Q = import('./scoreQueue').QueuedScore;

const q = (playerId: string, holeNumber: number, strokes: number | null, at: number, roundId = 'r1'): Q =>
  ({ roundId, playerId, holeNumber, strokes, at });
const flush = async (send: (e: Q) => Promise<void>) => replayQueue(await readQueue('r1'), send, removeFromQueue);
const fail = (code?: string) => Object.assign(new Error('nope'), code ? { code } : {});

/** Each test starts with an empty phone. */
const test = (name: string, fn: () => Promise<void>) => it(name, () => { disk.clear(); return fn(); });

describe('queue storage', () => {
  test('two quick taps on different players are both kept', async () => {
    await Promise.all([addToQueue(q('a', 1, 4, 1)), addToQueue(q('b', 1, 5, 2))]);
    expect((await readQueue('r1')).map(e => e.playerId)).toEqual(['a', 'b']);
  });
  test('keeps the latest per hole, including a clear; rounds are separate', async () => {
    await addToQueue(q('a', 1, 4, 1));
    await addToQueue(q('a', 1, null, 2));
    await addToQueue(q('a', 1, 7, 1, 'r2'));
    expect(await readQueue('r1')).toEqual([q('a', 1, null, 2)]);
    expect(await readQueue('r2')).toEqual([q('a', 1, 7, 1, 'r2')]);
  });
  test('a damaged queue reads as empty instead of throwing', async () => {
    disk.set(queueKey('r1'), '{not json');
    expect(await readQueue('r1')).toEqual([]);
    await addToQueue(q('a', 1, 4, 1));
    expect(await readQueue('r1')).toHaveLength(1);
  });
  test('round cache round-trips (as JSON: dates come back as strings)', async () => {
    expect(await readCache('r1')).toBeNull();
    await writeCache('r1', { createdAt: new Date('2026-12-01T00:00:00Z') });
    expect(await readCache('r1')).toEqual({ createdAt: '2026-12-01T00:00:00.000Z' });
  });
});

describe('replay', () => {
  test('sends only the latest per hole and empties the queue', async () => {
    await addToQueue(q('a', 1, 4, 1));
    await addToQueue(q('a', 1, 5, 2));
    await addToQueue(q('a', 2, 3, 3));
    const sent: Array<number | null> = [];
    await flush(async e => { sent.push(e.strokes); });
    expect(sent).toEqual([5, 3]);
    expect(await readQueue('r1')).toEqual([]);
  });
  test('42501 is dropped and the rest still go', async () => {
    await addToQueue(q('a', 1, 4, 1));
    await addToQueue(q('b', 1, 5, 2));
    const sent: string[] = [];
    await flush(async e => { if (e.playerId === 'a') throw fail('42501'); sent.push(e.playerId); });
    expect(sent).toEqual(['b']);
    expect(await readQueue('r1')).toEqual([]);
  });
  test('no signal keeps everything; the reconnect replay sends it', async () => {
    await addToQueue(q('a', 1, 4, 1));
    await addToQueue(q('b', 1, 5, 2));
    let tries = 0;
    await flush(async () => { tries++; throw fail(); });
    expect(tries).toBe(1);
    expect(await readQueue('r1')).toHaveLength(2);
    expect(withPending('r1', [], await readQueue('r1')).map(s => s.strokes)).toEqual([4, 5]);
    const sent: string[] = [];
    await flush(async e => { sent.push(e.playerId); });
    expect(sent).toEqual(['a', 'b']);
    expect(await readQueue('r1')).toEqual([]);
  });
  test('a correction made while the old value is in flight stays queued', async () => {
    await addToQueue(q('a', 1, 4, 1));
    await flush(async () => { await addToQueue(q('a', 1, 6, 2)); });
    expect(await readQueue('r1')).toEqual([q('a', 1, 6, 2)]);
  });
});
