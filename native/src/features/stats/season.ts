/** Season standings and head to head (web useSeasonLeaderboard / useHeadToHead). Throws on failure. */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Rival { id: string; name: string; net: number; rounds: number }
export interface Record2 { wins: number; losses: number; pushes: number; net: number; rounds: number }

export async function loadSeason(client: SupabaseClient, me: string): Promise<Rival[]> {
  const { data, error } = await client.rpc('get_season_leaderboard', { viewer_id: me });
  if (error) throw error;
  return ((data ?? []) as { friend_profile_id: string; friend_name: string | null; net_amount: number; round_count: number }[])
    .map((r) => ({ id: r.friend_profile_id, name: r.friend_name ?? 'Unknown', net: Number(r.net_amount ?? 0), rounds: Number(r.round_count ?? 0) }))
    .sort((a, b) => b.net - a.net);
}

export async function loadHeadToHead(client: SupabaseClient, me: string, other: string): Promise<Record2> {
  const { data, error } = await client.rpc('get_head_to_head', { viewer_id: me, other_id: other });
  if (error) throw error;
  type Row = { wins?: number; losses?: number; pushes?: number; net_amount?: number; round_count?: number };
  const r = ((Array.isArray(data) ? data[0] : data) ?? {}) as Row;
  return { wins: Number(r.wins ?? 0), losses: Number(r.losses ?? 0), pushes: Number(r.pushes ?? 0), net: Number(r.net_amount ?? 0), rounds: Number(r.round_count ?? 0) };
}
