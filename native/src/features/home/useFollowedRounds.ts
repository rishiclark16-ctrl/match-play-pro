/** Loads friends' live rounds and watched rounds; refreshes each minute and on return to the app. */
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../../supabase';
import { buildFollowed, friendIdsOf, type FollowedRound, type LivePlayerRow } from './followed';

export interface Followed { friends: FollowedRound[]; watching: FollowedRound[] }

const NONE: Followed = { friends: [], watching: [] };

async function details(ids: string[]) {
  const [players, scores] = await Promise.all([
    supabase.from('players').select('round_id, name, profile_id, profiles:profile_id(full_name, avatar_url)').in('round_id', ids),
    supabase.from('scores').select('round_id, hole_number').in('round_id', ids),
  ]);
  return { players: (players.data ?? []) as unknown as LivePlayerRow[], scores: scores.data ?? [] };
}

async function liveRounds(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('rounds').select('id, course_name, created_by').in('id', ids)
    .eq('status', 'active').order('created_at', { ascending: false }).limit(10);
  if (error) throw error;
  return data ?? [];
}

async function fetchFriends(userId: string): Promise<FollowedRound[]> {
  const f = await supabase.from('friendships').select('user_id, friend_id').eq('status', 'accepted')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`);
  if (f.error) throw f.error;
  const friendIds = friendIdsOf(f.data ?? [], userId);
  if (!friendIds.length) return [];
  const seats = await supabase.from('players').select('round_id').in('profile_id', friendIds).not('is_ghost', 'eq', true);
  if (seats.error) throw seats.error;
  const rounds = await liveRounds([...new Set((seats.data ?? []).map(p => p.round_id).filter((id): id is string => !!id))]);
  if (!rounds.length) return [];
  const ids = rounds.map(r => r.id);
  const [{ players, scores }, mine] = await Promise.all([
    details(ids),
    supabase.from('players').select('round_id').eq('profile_id', userId).in('round_id', ids),
  ]);
  const exclude = new Set([
    ...(mine.data ?? []).map(p => p.round_id as string),
    ...rounds.filter(r => r.created_by === userId).map(r => r.id),
  ]);
  return buildFollowed(rounds, players, scores, exclude);
}

async function fetchWatching(userId: string): Promise<FollowedRound[]> {
  const s = await supabase.from('round_spectators').select('round_id').eq('profile_id', userId);
  if (s.error) throw s.error;
  const rounds = await liveRounds((s.data ?? []).map(r => r.round_id));
  if (!rounds.length) return [];
  const { players, scores } = await details(rounds.map(r => r.id));
  return buildFollowed(rounds, players, scores);
}

export function useFollowedRounds(userId: string | null): Followed & { refresh: () => void } {
  const [state, setState] = useState<Followed>(NONE);
  const load = useCallback(async () => {
    if (!userId) { setState(NONE); return; }
    // These sections are extras: a failed refresh keeps what was there, silently.
    const [friends, watching] = await Promise.all([
      fetchFriends(userId).catch(() => null), fetchWatching(userId).catch(() => null),
    ]);
    setState(prev => ({ friends: friends ?? prev.friends, watching: watching ?? prev.watching }));
  }, [userId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [load]);

  return { ...state, refresh: load };
}
