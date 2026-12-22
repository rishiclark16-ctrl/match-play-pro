/** Live + recent rounds for the signed-in user (created or playing in), like useAllRoundsList. */
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../supabase';
import type { LoadState, RoundSummary } from './contracts';
import { useAuth } from './auth';
import { buildRoundSummaries } from './roundSummary';
import { onRoundsChanged } from './roundEvents';

export function useRoundList(limit = 20): LoadState<RoundSummary[]> & { refresh: () => void } {
  const { userId } = useAuth();
  const [state, setState] = useState<LoadState<RoundSummary[]>>({ status: 'loading' });

  const load = useCallback(async () => {
    if (!userId) { setState({ status: 'ready', data: [], stale: false }); return; }
    try {
      const [mine, seats] = await Promise.all([
        supabase.from('rounds').select('id, course_name, status, created_at, holes').eq('created_by', userId)
          .order('created_at', { ascending: false }).limit(limit),
        supabase.from('players').select('round_id').eq('profile_id', userId),
      ]);
      if (mine.error) throw mine.error;
      if (seats.error) throw seats.error;
      const mineIds = new Set((mine.data ?? []).map(r => r.id));
      const sharedIds = (seats.data ?? []).map(p => p.round_id).filter((id): id is string => !!id && !mineIds.has(id));
      let shared: typeof mine.data = [];
      if (sharedIds.length) {
        const res = await supabase.from('rounds').select('id, course_name, status, created_at, holes').in('id', sharedIds)
          .order('created_at', { ascending: false }).limit(limit);
        if (!res.error) shared = res.data ?? [];
      }
      const rounds = [...(mine.data ?? []), ...(shared ?? [])];
      const ids = rounds.map(r => r.id);
      const [pl, sc] = ids.length ? await Promise.all([
        supabase.from('players').select('id, round_id, name, order_index, is_ghost').in('round_id', ids),
        supabase.from('scores').select('round_id, hole_number, player_id').in('round_id', ids),
      ]) : [{ data: [] }, { data: [] }];
      setState({ status: 'ready', stale: false, data: buildRoundSummaries(rounds, pl.data ?? [], sc.data ?? [], limit) });
    } catch (e) {
      setState(prev => prev.status === 'ready' ? { ...prev, stale: true }
        : { status: 'error', message: "Couldn't load your rounds. Check your signal.", retry: () => { load(); } });
    }
  }, [userId, limit]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onRoundsChanged(load), [load]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') load(); });
    return () => sub.remove();
  }, [load]);

  return { ...state, refresh: load } as LoadState<RoundSummary[]> & { refresh: () => void };
}
