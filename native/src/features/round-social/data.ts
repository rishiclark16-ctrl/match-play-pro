/**
 * Round chat, round comments and feed reactions: same tables and rules as the web
 * hooks useRoundChat, useRoundComments and useRoundReactions (keep in step).
 * No React imports: the client is passed in. Writes never throw.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export const BODY_MAX = 500;
export type ThreadKind = 'chat' | 'comments';
export const THREAD_TABLE = { chat: 'round_messages', comments: 'round_comments' } as const;

export interface Post { id: string; authorId: string; authorName: string; body: string; createdAt: string }
type Row = { id: string; author_id: string; body: string; created_at: string; profiles: { full_name: string | null } | null };

/** Oldest first. Throws on failure. */
export async function loadPosts(client: SupabaseClient, kind: ThreadKind, roundId: string): Promise<Post[]> {
  const { data, error } = await client.from(THREAD_TABLE[kind])
    .select('id, author_id, body, created_at, profiles:author_id ( full_name )')
    .eq('round_id', roundId).order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, authorId: r.author_id, authorName: r.profiles?.full_name || 'Unknown', body: r.body, createdAt: r.created_at,
  }));
}

export async function sendPost(client: SupabaseClient, kind: ThreadKind, roundId: string, me: string, text: string): Promise<{ success: boolean; error?: string }> {
  const body = text.trim().slice(0, BODY_MAX);
  if (!body) return { success: false, error: 'Write something first.' };
  try {
    const { error } = await client.from(THREAD_TABLE[kind]).insert({ round_id: roundId, author_id: me, body });
    if (error) throw error;
    return { success: true };
  } catch (e) {
    // Row-level security: only players and the creator can use a round's chat.
    const denied = (e as { code?: string } | null)?.code === '42501';
    return { success: false, error: denied && kind === 'chat' ? 'Only players in this round can chat.' : "Couldn't send. Try again." };
  }
}

/** Own posts only. */
export async function deletePost(client: SupabaseClient, kind: ThreadKind, id: string, me: string): Promise<boolean> {
  try {
    const { error } = await client.from(THREAD_TABLE[kind]).delete().eq('id', id).eq('author_id', me);
    return !error;
  } catch { return false; }
}

export function timeAgo(iso: string, now = Date.now()): string {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 2) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs}h` : `${Math.floor(hrs / 24)}d`;
}

// --- reactions ---
export const REACTIONS = [
  { type: 'pay_up', label: 'Pay Up', icon: '💵' },
  { type: 'cold_blooded', label: 'Cold', icon: '🧊' },
  { type: 'robbery', label: 'Robbery', icon: '🚨' },
  { type: 'press_that', label: 'Press', icon: '⏫' },
  { type: 'respect', label: 'Respect', icon: '🏆' },
  { type: 'fraud', label: 'Fraud', icon: '🔍' },
] as const;
export type ReactionType = (typeof REACTIONS)[number]['type'];
export interface ReactionRow { round_id: string; reaction_type: string; user_id: string }
export interface ReactionSummary { type: ReactionType; label: string; icon: string; count: number; mine: boolean }

/** One batch for the whole feed. Throws on failure. */
export async function loadReactions(client: SupabaseClient, roundIds: string[]): Promise<ReactionRow[]> {
  if (!roundIds.length) return [];
  const { data, error } = await client.from('round_reactions').select('round_id, reaction_type, user_id').in('round_id', roundIds);
  if (error) throw error;
  return (data ?? []) as ReactionRow[];
}

/** Only reactions someone has given, in the picker's order. */
export function summarize(rows: ReactionRow[], roundId: string, me: string): ReactionSummary[] {
  const mine = rows.filter((r) => r.round_id === roundId);
  return REACTIONS.flatMap((x) => {
    const of = mine.filter((r) => r.reaction_type === x.type);
    return of.length ? [{ ...x, count: of.length, mine: of.some((r) => r.user_id === me) }] : [];
  });
}

/** The rows as they will be after `me` taps a reaction. */
export function toggled(rows: ReactionRow[], roundId: string, me: string, type: ReactionType): ReactionRow[] {
  const is = (r: ReactionRow) => r.round_id === roundId && r.user_id === me && r.reaction_type === type;
  return rows.some(is) ? rows.filter((r) => !is(r)) : [...rows, { round_id: roundId, user_id: me, reaction_type: type }];
}

/**
 * Optimistic reaction taps. `read`/`write` must reach the latest rows (a ref, not the
 * rows from the last render), so a quick second tap sees the first. Saves for one
 * reaction run in tap order; when the last one settles the screen shows what was saved.
 */
export function reactionToggler(deps: {
  read: () => ReactionRow[];
  write: (next: (rows: ReactionRow[]) => ReactionRow[]) => void;
  save: (roundId: string, type: ReactionType, on: boolean) => Promise<boolean>;
}) {
  const pending = new Map<string, { saved: boolean; count: number; chain: Promise<void> }>();
  return (roundId: string, me: string, type: ReactionType): Promise<void> => {
    const mine = (r: ReactionRow) => r.round_id === roundId && r.user_id === me && r.reaction_type === type;
    const had = deps.read().some(mine);
    const key = `${roundId}|${me}|${type}`;
    const p = pending.get(key) ?? { saved: had, count: 0, chain: Promise.resolve() };
    pending.set(key, p);
    p.count += 1;
    deps.write((rows) => toggled(rows, roundId, me, type));
    p.chain = p.chain.then(async () => {
      if (await deps.save(roundId, type, !had).catch(() => false)) p.saved = !had;
      p.count -= 1;
      if (p.count) return;
      pending.delete(key);
      if (deps.read().some(mine) !== p.saved) deps.write((rows) => toggled(rows, roundId, me, type));
    });
    return p.chain;
  };
}

export async function saveReaction(client: SupabaseClient, roundId: string, me: string, type: ReactionType, on: boolean): Promise<boolean> {
  try {
    const t = client.from('round_reactions');
    const { error } = on
      ? await t.insert({ round_id: roundId, user_id: me, reaction_type: type })
      : await t.delete().eq('round_id', roundId).eq('user_id', me).eq('reaction_type', type);
    return !error || (on && (error as { code?: string }).code === '23505');
  } catch { return false; }
}

/**
 * Wrap an async action so a second call while the first is running does nothing
 * (a double tap, or Return and Send in the same tick, used to post twice:
 * React state can't guard it because both handlers read the old `busy`).
 */
export function singleFlight<A extends unknown[]>(fn: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
  let running = false;
  return async (...args: A) => {
    if (running) return;
    running = true;
    try { await fn(...args); } finally { running = false; }
  };
}
