/** AsyncStorage wrappers for the per-round score queue and round cache. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cacheKey, enqueue, latestPerHole, queueKey, removeSent, type QueuedScore } from './scoreQueue';
import type { RoundData } from './contracts';


let chain: Promise<unknown> = Promise.resolve();
/** Serialise read-modify-write on the queue so two taps can't lose one. */
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

export async function readQueue(roundId: string): Promise<QueuedScore[]> {
  try { return latestPerHole(JSON.parse((await AsyncStorage.getItem(queueKey(roundId))) ?? '[]')); }
  catch { return []; }
}
export const addToQueue = (e: QueuedScore) => locked(async () => {
  const next = enqueue(await readQueue(e.roundId), e);
  await AsyncStorage.setItem(queueKey(e.roundId), JSON.stringify(next));
  return next;
});
export const removeFromQueue = (e: QueuedScore) => locked(async () => {
  const next = removeSent(await readQueue(e.roundId), e);
  await AsyncStorage.setItem(queueKey(e.roundId), JSON.stringify(next));
  return next;
});

export async function writeCache(roundId: string, data: unknown) {
  try { await AsyncStorage.setItem(cacheKey(roundId), JSON.stringify(data)); } catch { /* best effort */ }
}
export async function readCache(roundId: string): Promise<unknown> {
  try { return JSON.parse((await AsyncStorage.getItem(cacheKey(roundId))) ?? 'null'); } catch { return null; }
}
