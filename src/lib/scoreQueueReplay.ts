/**
 * Replays the phone's offline score queue (IndexedDB `pendingScores`) for every
 * round, not just the one on screen. Same failure rules as the native app
 * (`native/src/data/scoreQueue.ts`, keep in step):
 * - network errors, 401, 408, 429 and 5xx: keep the entry and stop (next trigger retries)
 * - 23xxx / 22xxx Postgres errors and any other 4xx: drop it (the caller logs it)
 * - 42501 (RLS): drop only while someone is signed in, else keep it
 * Only one replay runs at a time; a trigger during a replay makes it run once more.
 */

export interface QueuedScoreEntry {
  id: string;
  roundId: string;
  playerId: string;
  holeNumber: number;
  strokes: number;
  timestamp: number;
}

export type ReplayFailure = 'retry' | 'drop' | 'rls';

export function classifyFailure(err: unknown): ReplayFailure {
  const e = (err ?? {}) as { code?: unknown; status?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const status = typeof e.status === 'number' ? e.status : undefined;
  if (code === '42501') return 'rls';
  if (/^2[23]/.test(code)) return 'drop';
  if (status !== undefined) {
    if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
    if (status >= 400) return 'drop';
  }
  return 'retry';
}

/** Latest entry per player and hole; the older ones are superseded. */
export function latestPerHole<T extends QueuedScoreEntry>(entries: T[]): { latest: T[]; superseded: T[] } {
  const map = new Map<string, T>();
  for (const e of entries) {
    const k = `${e.playerId}:${e.holeNumber}`;
    const prev = map.get(k);
    if (!prev || e.timestamp > prev.timestamp) map.set(k, e);
  }
  const latest = [...map.values()].sort((a, b) => a.timestamp - b.timestamp);
  const keep = new Set(latest);
  return { latest, superseded: entries.filter(e => !keep.has(e)) };
}

export interface ReplayDeps<T extends QueuedScoreEntry = QueuedScoreEntry> {
  load: () => Promise<T[]>;
  /** Resolves on success; throws (or rejects) with the Supabase/HTTP error. */
  send: (e: T) => Promise<void>;
  /** Marks an entry done (sent, superseded or dropped). */
  done: (e: T) => Promise<void>;
  hasUser: () => Promise<boolean>;
  onDrop?: (e: T, err: unknown) => void;
}

export interface ReplayResult {
  sent: number;
  dropped: number;
  /** True when a retryable failure left entries queued. */
  stopped: boolean;
}

export async function replayScoreQueue<T extends QueuedScoreEntry>(deps: ReplayDeps<T>): Promise<ReplayResult> {
  const { latest, superseded } = latestPerHole(await deps.load());
  let sent = 0, dropped = 0;
  for (const e of latest) {
    try {
      await deps.send(e);
      sent++;
    } catch (err) {
      let kind = classifyFailure(err);
      if (kind === 'rls') kind = (await deps.hasUser().catch(() => false)) ? 'drop' : 'retry';
      if (kind === 'retry') return { sent, dropped, stopped: true };
      deps.onDrop?.(e, err);
      dropped++;
    }
    await deps.done(e);
    for (const s of superseded) if (s.playerId === e.playerId && s.holeNumber === e.holeNumber) await deps.done(s);
  }
  return { sent, dropped, stopped: false };
}

/** Runs `run` with at most one in flight; calls made meanwhile cause one more pass. */
export function singleFlight<R>(run: () => Promise<R>): () => Promise<R> {
  let current: Promise<R> | null = null;
  let again = false;
  const go = (): Promise<R> => {
    if (current) { again = true; return current; }
    current = (async () => {
      try {
        let r = await run();
        while (again) { again = false; r = await run(); }
        return r;
      } finally { current = null; }
    })();
    return current;
  };
  return go;
}
