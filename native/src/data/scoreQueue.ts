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

/**
 * Sends queued entries in order, removing each once the server has it. An RLS
 * refusal (not a scorekeeper) will never succeed, so it is dropped rather than
 * retried forever; any other failure stops the replay until the next trigger.
 */
export async function replayQueue(
  entries: QueuedScore[],
  send: (e: QueuedScore) => Promise<unknown>,
  remove: (e: QueuedScore) => Promise<unknown>,
): Promise<void> {
  for (const e of entries) {
    try { await send(e); } catch (err) {
      if ((err as { code?: string })?.code === '42501') { await remove(e); continue; }
      break;
    }
    await remove(e);
  }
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
