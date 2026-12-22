/** Feed and upcoming rounds: same RPCs as src/hooks/useSocialFeed.ts and useUpcomingRounds.ts. Throws on failure. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { blockedIdsFor, loadBlockedUsers, withoutBlocked } from '../../data/moderation';

export interface FeedScore { playerId: string; profileId: string | null; name: string; total: number; holesPlayed: number }
export interface FeedItem {
  roundId: string; courseName: string; completedAt: string; creatorId: string; creatorName: string;
  participantIds: string[]; games: string[]; comments: number; holes: number; scores: FeedScore[];
}
export interface RpcFeedRow {
  round_id: string; course_name: string; completed_at: string; creator_id: string; creator_name: string | null;
  participant_ids?: string[] | null; comment_count?: number | null; games?: { type?: string }[] | null;
}
type ScoreRow = { round_id: string; player_id: string; strokes: number };
type PlayerRow = { id: string; round_id: string; profile_id: string | null; name: string; is_ghost: boolean };

export function mapFeed(rows: RpcFeedRow[], players: PlayerRow[], scores: ScoreRow[], rounds: { id: string; holes: number }[]): FeedItem[] {
  return rows.map((row) => ({
    roundId: row.round_id,
    courseName: row.course_name,
    completedAt: row.completed_at,
    creatorId: row.creator_id,
    creatorName: row.creator_name || 'A golfer',
    participantIds: row.participant_ids ?? [],
    games: [...new Set((Array.isArray(row.games) ? row.games : []).map((g) => g?.type).filter((t): t is string => !!t))],
    comments: Number(row.comment_count ?? 0),
    holes: rounds.find((r) => r.id === row.round_id)?.holes ?? 18,
    scores: players.filter((p) => p.round_id === row.round_id && !p.is_ghost).map((p) => {
      const mine = scores.filter((s) => s.round_id === row.round_id && s.player_id === p.id);
      return { playerId: p.id, profileId: p.profile_id, name: p.name, total: mine.reduce((n, s) => n + s.strokes, 0), holesPlayed: mine.length };
    }).filter((s) => s.holesPlayed > 0).sort((a, b) => a.total - b.total),
  }));
}

/** PostgREST returns at most 1,000 rows a request, which a full feed of scores exceeds. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function loadFeed(client: SupabaseClient, me: string): Promise<FeedItem[]> {
  const [{ data, error }] = await Promise.all([
    client.rpc('get_social_feed_rounds', { viewer_id: me }),
    loadBlockedUsers(client, me),
  ]);
  if (error) throw error;
  const rows = withoutBlocked((data ?? []) as RpcFeedRow[], blockedIdsFor(me), (r) => r.creator_id);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.round_id);
  const [scores, players, rounds] = await Promise.all([
    allRows<ScoreRow>((a, b) => client.from('scores').select('round_id, player_id, strokes').in('round_id', ids).order('id').range(a, b)),
    allRows<PlayerRow>((a, b) => client.from('players').select('id, round_id, profile_id, name, is_ghost').in('round_id', ids).order('id').range(a, b)),
    client.from('rounds').select('id, holes').in('id', ids),
  ]);
  return mapFeed(rows, players, scores, (rounds.data ?? []) as { id: string; holes: number }[]);
}

export interface Upcoming {
  roundId: string; courseName: string; teeTime: string | null; creatorId: string; creatorName: string; participantNames: string[];
}
type RpcUpcoming = {
  round_id: string; course_name: string; tee_time?: string | null; creator_id: string;
  creator_name?: string | null; participant_names?: string[] | null;
};

export async function loadUpcoming(client: SupabaseClient, me: string): Promise<Upcoming[]> {
  const [{ data, error }] = await Promise.all([
    client.rpc('get_upcoming_rounds', { viewer_id: me }),
    loadBlockedUsers(client, me),
  ]);
  if (error) throw error;
  return withoutBlocked((data ?? []) as RpcUpcoming[], blockedIdsFor(me), (r) => r.creator_id).map((r) => ({
    roundId: r.round_id, courseName: r.course_name, teeTime: r.tee_time ?? null, creatorId: r.creator_id,
    creatorName: r.creator_name ?? 'Unknown', participantNames: r.participant_names ?? [],
  }));
}

export function shortDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'TBD';
}
