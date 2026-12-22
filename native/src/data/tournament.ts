/**
 * Tournament data. The RPC calls are the web's (@/lib/tournament/api, whose Supabase
 * import is shimmed to the native client). Live updates follow the contract in
 * docs/native-migration.md: private Realtime broadcast, plus a 20 s poll and a
 * refetch on resume while the screen is focused.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { fetchRoundTournamentId, fetchTournamentBoard, type TournamentBoard } from '@/lib/tournament/api';
import { supabase } from '../supabase';
import { useAuth } from './auth';

export const POLL_MS = 20_000;

export function useTournament(id: string | undefined) {
  const [board, setBoard] = useState<TournamentBoard | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!id) return;
    const seq = ++latest.current;
    try {
      const next = await fetchTournamentBoard(id);
      if (seq !== latest.current) return;
      setBoard(next);
      setStatus('ready');
    } catch {
      // A failed refresh keeps the board already on screen.
      if (seq === latest.current) setStatus(prev => (prev === 'ready' ? prev : 'error'));
    }
  }, [id]);

  useEffect(() => { setBoard(null); setStatus('loading'); }, [id]);

  useFocusEffect(useCallback(() => {
    load();
    const poll = setInterval(() => { if (AppState.currentState === 'active') load(); }, POLL_MS);
    const app = AppState.addEventListener('change', s => { if (s === 'active') load(); });
    return () => { clearInterval(poll); app.remove(); };
  }, [load]));

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    // The topic is fixed by the database trigger, so no unique suffix here.
    supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel = supabase.channel(`tournament:${id}`, { config: { private: true } })
        .on('broadcast', { event: 'scores' }, () => { clearTimeout(debounce); debounce = setTimeout(load, 400); });
      channel.subscribe();
    }).catch(() => {}); // the poll still runs
    return () => { cancelled = true; clearTimeout(debounce); if (channel) supabase.removeChannel(channel); };
  }, [id, load]);

  return { board, status, retry: () => { setStatus('loading'); load(); } };
}

export interface MyRound { id: string; course_name: string; created_at: string | null }

/** Live rounds you set up, to put into a tournament as your group. null while loading. */
export function useMyLiveRounds() {
  const { userId } = useAuth();
  const [rounds, setRounds] = useState<MyRound[] | null>(null);
  useFocusEffect(useCallback(() => {
    if (!userId) return;
    let live = true;
    supabase.from('rounds').select('id, course_name, created_at').eq('created_by', userId).neq('status', 'complete')
      .order('created_at', { ascending: false }).limit(10)
      .then(({ data, error }) => { if (live) setRounds(prev => (error ? prev ?? [] : data ?? [])); });
    return () => { live = false; };
  }, [userId]));
  return rounds;
}

/** The tournament this round is part of, if any. Signed out (demo rounds): never asks. */
export function useRoundTournamentId(roundId: string): string | null {
  const { userId } = useAuth();
  const [id, setId] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!userId) return;
    let live = true;
    fetchRoundTournamentId(roundId).then(t => { if (live) setId(t); }, () => {});
    return () => { live = false; };
  }, [roundId, userId]));
  return id;
}
