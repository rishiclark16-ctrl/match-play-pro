import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Round, Player, Score, Press, GameConfig, WolfPick } from '@/types/golf';
import { applyWolfPick } from '@/lib/games/wolf';
import { withWolfResults } from '@/lib/games/wolfRound';
import { saveRoundGames, type SaveGamesClient } from '@/lib/saveRoundGames';
import {
  transformRound,
  transformPlayer,
  transformScore,
  transformPress,
  DbRound,
  DbPlayer,
  DbScore,
  DbPress,
} from '@/lib/transformers';
import { withRetry, isSupabaseRetryable } from '@/lib/retry';
import { captureException } from '@/lib/sentry';
import { toast } from 'sonner';
import { capture } from '@/lib/posthog';
import { uniqueChannelName } from '@/lib/realtime';
import { finishRoundOnServer, NOT_SCOREKEEPER_MESSAGE } from '@/lib/finishRound';
import { useOnResume } from '@/hooks/useOnResume';
import { queueScore, getUnsyncedScores, cacheRound, getCachedRound, SCORE_QUEUED_EVENT } from '@/lib/offlineDb';

interface CachedRound { round: Round; players: Player[]; scores: Score[]; presses: Press[] }

/** Scores saved on this phone that haven't reached the server yet win over the server's. */
async function withPendingScores(roundId: string, scores: Score[]): Promise<Score[]> {
  let pending: Awaited<ReturnType<typeof getUnsyncedScores>> = [];
  try { pending = (await getUnsyncedScores()).filter(p => p.roundId === roundId); } catch { return scores; }
  if (pending.length === 0) return scores;
  const latest = new Map<string, (typeof pending)[number]>();
  for (const p of pending) {
    const k = `${p.playerId}:${p.holeNumber}`;
    const prev = latest.get(k);
    if (!prev || p.timestamp > prev.timestamp) latest.set(k, p);
  }
  const out = scores.filter(s => !latest.has(`${s.playerId}:${s.holeNumber}`));
  for (const p of latest.values()) {
    out.push({ id: `pending-${p.id}`, roundId, playerId: p.playerId, holeNumber: p.holeNumber, strokes: p.strokes });
  }
  return out;
}

export interface AsyncOperationResult {
  success: boolean;
  error?: string;
}

let queuedToastShown = false;

async function queueOnPhone(roundId: string, playerId: string, holeNumber: number, strokes: number) {
  try {
    await queueScore(roundId, playerId, holeNumber, strokes);
    window.dispatchEvent(new Event(SCORE_QUEUED_EVENT));
    if (!queuedToastShown) {
      queuedToastShown = true;
      toast('No signal. Scores are saved on this phone and will sync.');
      setTimeout(() => { queuedToastShown = false; }, 60_000);
    }
  } catch (e) {
    captureException(e instanceof Error ? e : new Error(String(e)), { context: 'queueScore', roundId });
    toast.error("Couldn't save that score. Check your signal and enter it again.");
  }
}

/** Holes already sent to the round funnel this session (per round). */
const holesTracked = new Set<string>();

export function useSupabaseRound(roundId: string | null) {
  const [round, setRound] = useState<Round | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [scores, setScores] = useState<Score[]>([]);
  const [presses, setPresses] = useState<Press[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);

  const [notFound, setNotFound] = useState(false);
  const hasData = useRef(false);

  // Load the round. `silent` refetches (app resume, reconnect) keep what's on screen.
  const load = useCallback(async (silent: boolean) => {
    if (!roundId) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError(null);

    try {
      const { data: roundData, error: roundError } = await supabase
        .from('rounds')
        .select('*')
        .eq('id', roundId)
        .maybeSingle();

      if (roundError) throw roundError;
      if (!roundData) {
        // A real "no such round" (deleted, or not shared with you), not a lost signal.
        setNotFound(true);
        setError('Round not found');
        return;
      }

      const [playersRes, scoresRes, pressesRes] = await Promise.all([
        supabase.from('players').select('*, profiles:profile_id(avatar_url)').eq('round_id', roundId).order('order_index'),
        supabase.from('scores').select('*').eq('round_id', roundId),
        supabase.from('presses').select('*').eq('round_id', roundId),
      ]);
      if (playersRes.error) throw playersRes.error;
      if (scoresRes.error) throw scoresRes.error;
      if (pressesRes.error) throw pressesRes.error;

      const transformedPresses = (pressesRes.data || []).map(p => transformPress(p));
      const nextRound = { ...transformRound(roundData), presses: transformedPresses };
      const nextPlayers = (playersRes.data || []).map(p => transformPlayer(p));
      const serverScores = (scoresRes.data || []).map(s => transformScore(s));
      const nextScores = await withPendingScores(roundId, serverScores);

      setNotFound(false);
      setRound(nextRound);
      setPlayers(nextPlayers);
      setScores(nextScores);
      setPresses(transformedPresses);
      setIsOnline(true);
      hasData.current = true;
      cacheRound(roundId, { round: nextRound, players: nextPlayers, scores: serverScores, presses: transformedPresses } satisfies CachedRound)
        .catch(() => { /* cache is best effort */ });
    } catch (err) {
      setIsOnline(false);
      if (hasData.current) return; // keep the round on screen; resume/reconnect refetches
      // No signal on first open: show the last copy saved on this phone, if any.
      const cached = await getCachedRound(roundId).catch(() => null) as CachedRound | null;
      if (cached?.round) {
        setRound(cached.round);
        setPlayers(cached.players);
        setScores(await withPendingScores(roundId, cached.scores));
        setPresses(cached.presses);
        hasData.current = true;
        return;
      }
      captureException(err instanceof Error ? err : new Error(String(err)), { context: 'loadRound', roundId });
      setError('Failed to load round');
    } finally {
      setLoading(false);
    }
  }, [roundId]);

  useEffect(() => {
    hasData.current = false;
    setNotFound(false);
    load(false);
  }, [load]);

  // Realtime misses what happened while the phone was locked or offline.
  const refetch = useCallback(() => load(true), [load]);
  useOnResume(refetch, !!roundId);

  // Subscribe to realtime updates
  useEffect(() => {
    if (!roundId) return;

    const channel = supabase
      .channel(uniqueChannelName(`round:${roundId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scores', filter: `round_id=eq.${roundId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const newScore = transformScore(payload.new as DbScore);
            setScores(prev => {
              const existing = prev.findIndex(
                s => s.playerId === newScore.playerId && s.holeNumber === newScore.holeNumber
              );
              if (existing >= 0) {
                const updated = [...prev];
                updated[existing] = newScore;
                return updated;
              }
              return [...prev, newScore];
            });
          } else if (payload.eventType === 'DELETE') {
            const oldScore = payload.old as { id?: string };
            setScores(prev => prev.filter(s => s.id !== oldScore.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `round_id=eq.${roundId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newPlayer = transformPlayer(payload.new as DbPlayer);
            setPlayers(prev => [...prev, newPlayer].sort((a, b) => a.orderIndex - b.orderIndex));
          } else if (payload.eventType === 'DELETE') {
            const oldPlayer = payload.old as { id?: string };
            setPlayers(prev => prev.filter(p => p.id !== oldPlayer.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rounds', filter: `id=eq.${roundId}` },
        (payload) => {
          const updated = transformRound(payload.new as DbRound);
          setRound(prev => prev ? { ...updated, presses: prev.presses } : updated);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'presses', filter: `round_id=eq.${roundId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newPress = transformPress(payload.new as DbPress);
            setPresses(prev => [...prev, newPress]);
            setRound(prev => prev ? { ...prev, presses: [...prev.presses, newPress] } : prev);
          }
        }
      )
      .subscribe((status, err) => {
        if (status === 'SUBSCRIBED') {
          setIsOnline(true);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          // Realtime error handled
          setIsOnline(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roundId]);

  // Save score (with optimistic update)
  const saveScore = useCallback(async (playerId: string, holeNumber: number, strokes: number) => {
    if (!roundId) return;

    // Optimistic update - use crypto.randomUUID with fallback for older browsers
    const tempId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `temp-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
    const newScore: Score = {
      id: tempId,
      roundId,
      playerId,
      holeNumber,
      strokes
    };

    setScores(prev => {
      const existing = prev.findIndex(
        s => s.playerId === playerId && s.holeNumber === holeNumber
      );
      if (existing >= 0) {
        const updated = [...prev];
        updated[existing] = { ...updated[existing], strokes };
        return updated;
      }
      return [...prev, newScore];
    });

    // No signal at all: keep it on the phone and sync later, don't spin on retries.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await queueOnPhone(roundId, playerId, holeNumber, strokes);
      setIsOnline(false);
      return;
    }

    // Sync to Supabase with retry
    try {
      await withRetry(
        async () => {
          const { error } = await supabase
            .from('scores')
            .upsert({
              round_id: roundId,
              player_id: playerId,
              hole_number: holeNumber,
              strokes,
              updated_at: new Date().toISOString()
            }, {
              onConflict: 'player_id,hole_number'
            });

          if (error) throw error;
        },
        {
          maxAttempts: 3,
          isRetryable: isSupabaseRetryable,
        }
      );
      setIsOnline(true);
      capture('score_entered', { hole_number: holeNumber, round_id: roundId });
      // Round funnel: one event per round per hole (created -> hole 1 -> hole 9 -> finished).
      const key = `${roundId}:${holeNumber}`;
      if (!holesTracked.has(key)) {
        holesTracked.add(key);
        capture('round_hole_scored', { round_id: roundId, hole_number: holeNumber });
      }
    } catch (err) {
      console.error('Error saving score after retries:', err);
      setIsOnline(false);
      // Keep the optimistic update and save it on the phone; it syncs when back online.
      // (Before, a failed save lived only in memory and was lost if the app closed.)
      await queueOnPhone(roundId, playerId, holeNumber, strokes);
    }
  }, [roundId]);

  // Add press
  const addPress = useCallback(async (press: Press): Promise<AsyncOperationResult> => {
    if (!roundId) return { success: false, error: 'No round ID' };

    try {
      const { error } = await supabase
        .from('presses')
        .insert({
          round_id: roundId,
          initiated_by: press.initiatedBy || null,
          start_hole: press.startHole,
          stakes: press.stakes,
          status: press.status
        });

      // Another phone already added this press (unique per round, hole and player).
      if (error && (error as { code?: string }).code === '23505') return { success: true };
      if (error) throw error;
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add press';
      // Press error handled
      captureException(err instanceof Error ? err : new Error(message), {
        context: 'addPress',
        roundId,
        pressStartHole: press.startHole
      });
      toast.error('Failed to add press', { description: 'Please try again' });
      return { success: false, error: message };
    }
  }, [roundId]);

  // Complete round. Scorekeepers may finish (see lib/finishRound.ts); a refusal or a
  // failed request is always shown, never swallowed.
  const completeRound = useCallback(async (): Promise<AsyncOperationResult> => {
    if (!roundId) return { success: false, error: 'No round ID' };

    const outcome = await finishRoundOnServer(supabase, roundId);
    if (outcome.ok) {
      setRound(prev => prev ? { ...prev, status: 'complete' } : null);
      return { success: true };
    }

    if (outcome.reason === 'not_scorekeeper') {
      toast.error(NOT_SCOREKEEPER_MESSAGE);
      return { success: false, error: outcome.message };
    }

    const err = outcome.error instanceof Error ? outcome.error : new Error(outcome.message);
    captureException(err, { context: 'completeRound', roundId });
    toast.error("Couldn't finish the round", { description: 'Check your signal and try again' });
    return { success: false, error: outcome.message };
  }, [roundId]);

  // Update games configuration
  const updateGames = useCallback(async (games: GameConfig[]): Promise<AsyncOperationResult> => {
    if (!roundId) return { success: false, error: 'No round ID' };

    // Through set_round_games() so promoted scorekeepers can write too; a write that
    // RLS filters out (zero rows) is reported, not treated as saved.
    const outcome = await saveRoundGames(supabase as unknown as SaveGamesClient, roundId, games);
    if (outcome.ok) {
      setRound(prev => prev ? { ...prev, games } : null);
      return { success: true };
    }
    if (outcome.reason === 'not_scorekeeper') {
      toast.error(outcome.message);
    } else {
      captureException(outcome.error instanceof Error ? outcome.error : new Error(outcome.message), {
        context: 'updateGames',
        roundId,
        gameTypes: games.map(g => g.type)
      });
      toast.error("Couldn't save that change", { description: 'Check your signal and try again' });
    }
    return { success: false, error: outcome.message };
  }, [roundId]);

  // Record the wolf's pick on a hole. Starts from the server's games so the write never
  // drops another phone's change, and stores the re-scored wolfResults alongside.
  const saveWolfPick = useCallback(async (gameId: string, pick: WolfPick): Promise<AsyncOperationResult> => {
    if (!roundId || !round) return { success: false, error: 'No round' };
    let base: GameConfig[] = round.games ?? [];
    try {
      const { data } = await supabase.from('rounds').select('games').eq('id', roundId).maybeSingle();
      if (Array.isArray(data?.games)) base = data.games as unknown as GameConfig[];
    } catch { /* offline: use what's on screen */ }
    const next = withWolfResults({ ...round, games: applyWolfPick(base, gameId, pick) }, players, scores);
    return updateGames(next.games);
  }, [roundId, round, players, scores, updateGames]);

  // Wolf hole results come from the recorded picks and the current scores.
  const roundWithWolf = useMemo(() => withWolfResults(round, players, scores), [round, players, scores]);

  return {
    round: roundWithWolf,
    players,
    scores,
    presses,
    loading,
    error,
    notFound,
    refetch,
    isOnline,
    saveScore,
    addPress,
    completeRound,
    updateGames,
    saveWolfPick,
  };
}
