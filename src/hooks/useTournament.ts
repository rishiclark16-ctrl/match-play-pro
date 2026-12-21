import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchMyTournaments, fetchRoundTournamentId, fetchTournamentBoard } from '@/lib/tournament/api';
import { cardsFromRounds } from '@/lib/tournament/fromBoard';
import { buildLeaderboard } from '@/lib/tournament/leaderboard';
import { placeChanges, placesOf } from '@/lib/tournament/live';
import { useOnResume } from '@/hooks/useOnResume';

export type LiveState = 'connecting' | 'live' | 'polling';

/**
 * Live link to a tournament. Every score saved in any of its rounds sends a private
 * broadcast to `tournament:<id>` (migration 20261221000000), so the board refreshes
 * within a second. The board is still re-read every 20 s in case the socket drops.
 */
function useTournamentLive(id: string | undefined, onChange: () => void): LiveState {
  const [state, setState] = useState<LiveState>('connecting');
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Several groups score at once: one refetch per burst.
    const bump = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; cb.current(); }, 400);
    };
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token);
      } catch { /* the channel still tries with the default token */ }
      if (cancelled) return;
      channel = supabase
        .channel(`tournament:${id}`, { config: { private: true } })
        .on('broadcast', { event: 'scores' }, bump)
        .subscribe(status => {
          if (status === 'SUBSCRIBED') { setState('live'); cb.current(); }
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setState('polling');
        });
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [id]);
  return state;
}

/** Tournament + leaderboard across every group, live. */
export function useTournament(id: string | undefined) {
  const query = useQuery({
    queryKey: ['tournament', id],
    queryFn: () => fetchTournamentBoard(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  const live = useTournamentLive(id, () => { query.refetch(); });
  useOnResume(() => { if (id) query.refetch(); });

  const board = query.data ?? null;
  const { cards, standings } = useMemo(() => {
    if (!board) return { cards: [], standings: [] };
    const { tournament: t } = board;
    const cards = cardsFromRounds(board.rounds, board.players, board.scores);
    return { cards, standings: buildLeaderboard(cards, { format: t.format, entryFee: t.entryFee, payouts: t.payouts }) };
  }, [board]);

  // Arrows for whoever moved since the last update; they stay until the next change.
  const prev = useRef<Map<string, number> | null>(null);
  const [moves, setMoves] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!standings.length) return;
    const changes = placeChanges(prev.current, standings);
    if (changes.size) setMoves(changes);
    prev.current = placesOf(standings);
  }, [standings]);

  return {
    board, cards, standings, moves, live,
    updatedAt: query.dataUpdatedAt,
    isLoading: query.isLoading, error: query.error, refetch: query.refetch,
  };
}

/** The tournament this round is part of (scorecard banner, leaderboard link). */
export function useRoundTournamentId(roundId: string | undefined) {
  const { data } = useQuery({
    queryKey: ['round-tournament', roundId],
    queryFn: () => fetchRoundTournamentId(roundId!),
    enabled: !!roundId,
    staleTime: 60_000,
  });
  return data ?? null;
}

/** Every tournament the user is in (Home card, the tournaments list). */
export function useMyTournaments() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-tournaments'],
    queryFn: () => fetchMyTournaments(),
    staleTime: 30_000,
  });
  return { tournaments: data ?? [], isLoading };
}
