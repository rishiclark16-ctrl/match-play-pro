import { useState, useEffect, useMemo, useCallback } from 'react';
import { withWolfResults } from '@/lib/games/wolfRound';
import { supabase } from '@/integrations/supabase/client';
import { useRounds } from '@/hooks/useRounds';
import { Round, Player, Score, Press } from '@/types/golf';
import { transformPlayer, transformRound, type DbPlayer, type DbRound } from '@/lib/transformers';
import { withRetry } from '@/lib/retry';
import { captureException } from '@/lib/sentry';

/** Postgres 22P02: the id in the link isn't an id at all. */
const isBadId = (e: unknown) => (e as { code?: string } | null)?.code === '22P02';

interface UseRoundDataResult {
  round: Round | null;
  players: Player[];
  scores: Score[];
  presses: Press[];
  loading: boolean;
  /** The round couldn't be loaded (no signal, server trouble). Not the same as "no such round". */
  loadFailed: boolean;
  retry: () => void;
  isLocalData: boolean;
}

/**
 * Hook to fetch round data from local storage or Supabase
 * Prioritizes local storage, falls back to Supabase for shared rounds
 */
export function useRoundData(roundId: string | undefined): UseRoundDataResult {
  const { getRoundById, getScoresForRound, getPlayersForRound, getPressesForRound } = useRounds();

  const [supabaseRound, setSupabaseRound] = useState<Round | null>(null);
  const [supabasePlayers, setSupabasePlayers] = useState<Player[]>([]);
  const [supabaseScores, setSupabaseScores] = useState<Score[]>([]);
  const [supabasePresses, setSupabasePresses] = useState<Press[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);

  // Try local storage first
  const localRound = getRoundById(roundId || '');

  useEffect(() => {
    if (localRound || !roundId) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    // All or nothing: a round shown without its scores or presses gives the wrong money.
    const fetchAll = async () => {
      const { data: roundData, error: roundError } = await supabase
        .from('rounds').select('*').eq('id', roundId).maybeSingle();
      if (roundError) throw roundError;
      if (!roundData) return null;

      const [playersRes, scoresRes, pressesRes] = await Promise.all([
        supabase.from('players').select('*').eq('round_id', roundId).order('order_index'),
        supabase.from('scores').select('*').eq('round_id', roundId),
        supabase.from('presses').select('*').eq('round_id', roundId),
      ]);
      if (playersRes.error) throw playersRes.error;
      if (scoresRes.error) throw scoresRes.error;
      if (pressesRes.error) throw pressesRes.error;

      // Same transform as the live scorecard (useSupabaseRound): handicap mode and
      // tee sets decide each player's strokes, so settle-up must read them too.
      const round: Round = {
        ...transformRound(roundData as unknown as DbRound),
        createdBy: roundData.created_by ?? null,
      };
      // transformPlayer keeps isGhost, manualStrokes and teeSetId: without them the
      // ghost pot never showed and manual strokes were lost at settle-up.
      const players: Player[] = (playersRes.data || []).map(p => transformPlayer(p as unknown as DbPlayer));
      const scores: Score[] = (scoresRes.data || []).map(s => ({
        id: s.id,
        roundId: s.round_id || '',
        playerId: s.player_id || '',
        holeNumber: s.hole_number,
        strokes: s.strokes,
      }));
      const presses: Press[] = (pressesRes.data || []).map(p => ({
        id: p.id,
        startHole: p.start_hole,
        initiatedBy: p.initiated_by || undefined,
        stakes: Number(p.stakes),
        status: (p.status === 'complete' ? 'won' : p.status) as 'active' | 'won' | 'lost' | 'pushed',
        winnerId: p.winner_id || undefined,
      }));
      return { round, players, scores, presses };
    };

    setLoading(true);
    setLoadFailed(false);
    // iOS drops idle connections, so the first request after a pause can fail once.
    withRetry(fetchAll, { maxAttempts: 3, initialDelay: 400, isRetryable: e => !isBadId(e) })
      .then(loaded => {
        if (cancelled) return;
        setSupabaseRound(loaded?.round ?? null);
        setSupabasePlayers(loaded?.players ?? []);
        setSupabaseScores(loaded?.scores ?? []);
        setSupabasePresses(loaded?.presses ?? []);
      })
      .catch((err: unknown) => {
        if (cancelled || isBadId(err)) return; // a broken link is "not found"
        captureException(err instanceof Error ? err : new Error(String((err as { message?: string })?.message ?? err)), { context: 'useRoundData', roundId });
        setLoadFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [roundId, localRound, attempt]);

  // Use local or Supabase data
  const round = localRound || supabaseRound;
  const scores = localRound ? getScoresForRound(roundId || '') : supabaseScores;
  const players = localRound ? getPlayersForRound(roundId || '') : supabasePlayers;
  const presses = localRound ? getPressesForRound(roundId || '') : supabasePresses;

  // Wolf hole results come from the recorded picks and the scores.
  const roundWithWolf = useMemo(() => withWolfResults(round, players, scores), [round, players, scores]);

  return {
    round: roundWithWolf,
    players,
    scores,
    presses,
    loading,
    loadFailed,
    retry,
    isLocalData: !!localRound,
  };
}
