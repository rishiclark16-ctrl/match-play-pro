/**
 * Flushes offline score queues. One flush per round at a time (a per-round lock), shared
 * by the round screen (useRound) and the app-wide flusher (useQueueFlusher). A score
 * queued while a flush is running marks the round dirty, so the running flush goes round
 * again instead of leaving it for the next trigger. Callers that need the queue empty
 * (Finish round) await flushRound.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readQueue, removeFromQueue } from './storage';
import { replayQueue, type QueuedScore, type ReplayOptions } from './scoreQueue';

export const QUEUE_PREFIX = 'match:score-queue:';

export interface FlushDeps extends ReplayOptions {
  send: (e: QueuedScore) => Promise<unknown>;
}

const running = new Map<string, Promise<void>>();
const dirty = new Set<string>();

export function flushRound(roundId: string, deps: FlushDeps): Promise<void> {
  const current = running.get(roundId);
  if (current) { dirty.add(roundId); return current; }
  const run = (async () => {
    try {
      for (;;) {
        dirty.delete(roundId);
        const entries = await readQueue(roundId);
        if (entries.length === 0) break;
        const { stopped } = await replayQueue(entries, deps.send, removeFromQueue, deps);
        if (stopped) break;
        // Anything left was queued during this pass (or newer than what was sent): go again.
        if (!dirty.has(roundId) && (await readQueue(roundId)).length === 0) break;
      }
    } finally { running.delete(roundId); dirty.delete(roundId); }
  })();
  running.set(roundId, run);
  return run;
}

/** Round ids with a stored queue (empty or not). */
export async function queuedRoundIds(): Promise<string[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    return keys.filter(k => k.startsWith(QUEUE_PREFIX)).map(k => k.slice(QUEUE_PREFIX.length));
  } catch { return []; }
}

/** Replays every round's queue (app foreground / reconnect). */
export async function flushAllRounds(deps: FlushDeps): Promise<void> {
  const ids = await queuedRoundIds();
  await Promise.all(ids.map(id => flushRound(id, deps).catch(() => {})));
}
