/**
 * Pure helpers for the offline score queue (no React Native imports, tested with bun).
 * A queue holds at most one entry per player+hole: the latest wins, so replay
 * sends only the latest score for each hole.
 */
import type { Score } from '../engine';

export interface QueuedScore {
  roundId: string;
  playerId: string;
  holeNumber: number;
  /** null = clear the score (delete). */
  strokes: number | null;
  /** ms since epoch; later wins. */
  at: number;
}

export const queueKey = (roundId: string) => `match:score-queue:${roundId}`;
export const cacheKey = (roundId: string) => `match:round-cache:${roundId}`;
const k = (playerId: string, hole: number) => `${playerId}:${hole}`;

/** Adds an entry, replacing any older one for the same player+hole. */
export function enqueue(queue: QueuedScore[], entry: QueuedScore): QueuedScore[] {
  const out = queue.filter(q => k(q.playerId, q.holeNumber) !== k(entry.playerId, entry.holeNumber));
  const prev = queue.find(q => k(q.playerId, q.holeNumber) === k(entry.playerId, entry.holeNumber));
  if (prev && prev.at > entry.at) return queue;
  out.push(entry);
  return out;
}

/** Collapses any list to the latest entry per player+hole (defensive, for old data). */
export function latestPerHole(queue: QueuedScore[]): QueuedScore[] {
  return queue.reduce<QueuedScore[]>((acc, q) => enqueue(acc, q), []);
}

/** Removes an entry once it reached the server, unless a newer one replaced it meanwhile. */
export function removeSent(queue: QueuedScore[], sent: QueuedScore): QueuedScore[] {
  return queue.filter(q => !(q.playerId === sent.playerId && q.holeNumber === sent.holeNumber && q.at <= sent.at));
}

export type ReplayFailure = 'retry' | 'drop' | 'rls';

/**
 * What a failed send means. Network failures (no code), timeouts, rate limits and
 * server errors are worth retrying later; constraint and data errors (23xxx, 22xxx)
 * and other 4xx will never succeed; 42501 is an RLS refusal, which is only
 * permanent if the phone still has a signed-in user.
 */
export function classifyFailure(err: unknown): ReplayFailure {
  const e = (err ?? {}) as { code?: unknown; status?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const status = typeof e.status === 'number' ? e.status : undefined;
  if (code === '42501') return 'rls';
  if (/^2[23]/.test(code)) return 'drop';
  // supabase-js errors usually carry no HTTP status, so decide by code:
  // PostgREST JWT/auth codes are retryable (sign-in refresh), other PGRST codes
  // (e.g. PGRST204 unknown column) and SQL errors like 42703 never succeed.
  if (/^PGRST30\d$/.test(code)) return 'retry';
  if (/^PGRST/.test(code) || /^42/.test(code)) return 'drop';
  if (status !== undefined) {
    if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
    if (status >= 400) return 'drop';
  }
  return 'retry';
}

export interface ReplayOptions {
  /** True when a user is signed in; a 42501 without one keeps the entry. */
  hasUser?: () => Promise<boolean>;
  /** Called for each entry dropped as permanently failing (log it). */
  onDrop?: (e: QueuedScore, err: unknown) => void;
}

/**
 * Sends queued entries in order, removing each once the server has it. Permanent
 * failures are dropped (via onDrop) and the replay carries on; a retryable failure
 * stops it until the next trigger. Returns stopped: true when it stopped early.
 */
export async function replayQueue(
  entries: QueuedScore[],
  send: (e: QueuedScore) => Promise<unknown>,
  remove: (e: QueuedScore) => Promise<unknown>,
  opts: ReplayOptions = {},
): Promise<{ stopped: boolean }> {
  for (const e of entries) {
    try { await send(e); } catch (err) {
      let kind = classifyFailure(err);
      if (kind === 'rls') {
        const signedIn = opts.hasUser ? await opts.hasUser().catch(() => false) : true;
        kind = signedIn ? 'drop' : 'retry';
      }
      if (kind === 'retry') return { stopped: true };
      opts.onDrop?.(e, err);
      await remove(e);
      continue;
    }
    await remove(e);
  }
  return { stopped: false };
}

/** Scores saved on this phone but not on the server override the server's. */
export function withPending(roundId: string, scores: Score[], queue: QueuedScore[]): Score[] {
  const pending = latestPerHole(queue.filter(q => q.roundId === roundId));
  if (pending.length === 0) return scores;
  const keys = new Set(pending.map(p => k(p.playerId, p.holeNumber)));
  const out = scores.filter(s => !keys.has(k(s.playerId, s.holeNumber)));
  for (const p of pending) {
    if (p.strokes == null) continue;
    out.push({ id: `pending-${p.playerId}-${p.holeNumber}`, roundId, playerId: p.playerId, holeNumber: p.holeNumber, strokes: p.strokes });
  }
  return out;
}

/** Applies one score change (or clear) to a list, optimistic-UI style. */
export function applyScore(scores: Score[], roundId: string, playerId: string, holeNumber: number, strokes: number | null): Score[] {
  const i = scores.findIndex(s => s.playerId === playerId && s.holeNumber === holeNumber);
  if (strokes == null) return i < 0 ? scores : scores.filter((_, j) => j !== i);
  if (i >= 0) { const next = [...scores]; next[i] = { ...next[i], strokes }; return next; }
  return [...scores, { id: `local-${playerId}-${holeNumber}`, roundId, playerId, holeNumber, strokes }];
}

/** Applies a realtime row (insert/update by player+hole, delete by id). */
export function applyRealtime(scores: Score[], event: 'INSERT' | 'UPDATE' | 'DELETE', row: Score | { id?: string }): Score[] {
  if (event === 'DELETE') return scores.filter(s => s.id !== (row as { id?: string }).id);
  const s = row as Score;
  const i = scores.findIndex(x => x.playerId === s.playerId && x.holeNumber === s.holeNumber);
  if (i < 0) return [...scores, s];
  const next = [...scores]; next[i] = s; return next;
}

/** Creator (created_by or seat 0) or listed scorekeeper, like the web's useScorekeeper. */
export function canScoreFor(userId: string | null, createdBy: string | null | undefined, scorekeeperIds: string[] | null | undefined, players: { profileId?: string | null; orderIndex: number }[]): boolean {
  if (!userId) return false;
  if (createdBy === userId) return true;
  if (players.find(p => p.orderIndex === 0)?.profileId === userId) return true;
  return (scorekeeperIds ?? []).includes(userId);
}

/** A unique realtime channel name (same reason as src/lib/realtime.ts). */
export function uniqueChannelName(base: string): string {
  return `${base}:${Math.random().toString(36).slice(2, 10)}`;
}
