import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchMyTournaments, fetchRoundTournamentId, fetchTournamentBoard } from '@/lib/tournament/api';
import { cardsFromRounds } from '@/lib/tournament/fromBoard';
import { computeTournament, type TournamentView } from '@/lib/tournament/board';
import { fetchPosts } from '@/lib/tournament/api';
import { isFinal } from '@/lib/tournament/live';
import { placeChanges, placesOf } from '@/lib/tournament/live';
import { useQueryClient } from '@tanstack/react-query';
import { useOnResume } from '@/hooks/useOnResume';
import { patchBoard, type ScoreSignal } from '@/lib/tournament/patch';
import type { TournamentBoard } from '@/lib/tournament/api';
import { logger } from '@/lib/logger';

export type LiveState = 'connecting' | 'live' | 'polling';

/**
 * Live link to a tournament. Every score saved in any of its rounds sends a private
 * broadcast to `tournament:<id>` (migration 20261221000000). Since 20261222100000 the
 * message carries the score, and `onScore` patches the cached board without a refetch;
 * anything it can't patch (a round joining, settings, older triggers) refetches once per
 * burst. The board is still re-read every 60 s while live, 20 s if the socket is down.
 */
function useTournamentLive(id: string | undefined, onChange: () => void, onPost?: () => void, onScore?: (s: ScoreSignal) => boolean): LiveState {
  const [state, setState] = useState<LiveState>('connecting');
  const cb = useRef(onChange);
  cb.current = onChange;
  const postCb = useRef(onPost);
  postCb.current = onPost;
  const scoreCb = useRef(onScore);
  scoreCb.current = onScore;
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
        .on('broadcast', { event: 'scores' }, (msg: { payload?: ScoreSignal }) => {
          if (!msg.payload || !scoreCb.current?.(msg.payload)) bump();
        })
        .on('broadcast', { event: 'posts' }, () => postCb.current?.())
        .subscribe(status => {
          if (status === 'SUBSCRIBED') { setState('live'); cb.current(); }
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setState('polling');
            // Sentry: a failing live channel means every board is on the 20 s fallback.
            logger.error('Tournament live channel failed', new Error(`tournament channel ${status}`), { data: { status } });
          } else if (status === 'CLOSED') setState('polling');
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
  const liveRef = useRef<LiveState>('connecting');
  const query = useQuery({
    queryKey: ['tournament', id],
    queryFn: () => fetchTournamentBoard(id!),
    enabled: !!id,
    refetchInterval: () => (liveRef.current === 'live' ? 60_000 : 20_000),
    refetchOnWindowFocus: true,
  });
  const qc = useQueryClient();
  const live = useTournamentLive(
    id,
    () => { query.refetch(); },
    () => { qc.invalidateQueries({ queryKey: ['tournament-posts', id] }); },
    signal => {
      const cur = qc.getQueryData<TournamentBoard | null>(['tournament', id]);
      const next = cur ? patchBoard(cur, signal) : null;
      if (!next) return false;
      if (next !== cur) qc.setQueryData(['tournament', id], next);
      return true;
    },
  );
  liveRef.current = live;
  useEffect(() => {
    // Sentry: the board RPC failing means nobody in the tournament sees standings.
    if (query.error) logger.error('Tournament board failed to load', query.error, { data: { tournamentId: id } });
  }, [query.error, id]);
  useOnResume(() => { if (id) query.refetch(); });

  const board = query.data ?? null;
  const { cards, standings, view, final } = useMemo(() => {
    if (!board) return { cards: [], standings: [], view: null as TournamentView | null, final: false };
    const { tournament: t } = board;
    const c = t.config;
    const cards = cardsFromRounds(board.rounds, board.players, board.scores, { pct: c.handicapPct, cap: c.handicapCap });
    const final = isFinal(t.status, board.rounds.map(r => r.status));
    const view = computeTournament(cards, { format: t.format, entryFee: t.entryFee, payouts: t.payouts, config: c, final });
    return { cards, standings: view.overall, view, final };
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
    board, cards, standings, view, final, moves, live,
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

/** The tournament's feed, newest first; refreshed live by the "posts" broadcast. */
export function useTournamentPosts(id: string | undefined) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['tournament-posts', id],
    queryFn: () => fetchPosts(id!),
    enabled: !!id,
    refetchInterval: 60_000,
  });
  return { posts: data ?? [], isLoading, refetch };
}
