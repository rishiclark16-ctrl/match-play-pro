/**
 * One round, live: same queries and transformers as src/hooks/useSupabaseRound.ts.
 * Scores are optimistic; a failed or offline save goes to a per-round queue in
 * AsyncStorage (latest per player+hole) and replays on reconnect and on resume.
 * Only scorekeepers can write scores (RLS), so canScore gates the UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '../supabase';
import {
  transformRound, transformPlayer, transformScore, transformPress, withWolfResults,
  type DbScore, type DbPlayer, type PropBet,
} from '../engine';
import type { RoundData, UseRound, LoadState, WriteResult } from './contracts';
import type { GameConfig } from '../engine';
import { finishRoundOnServer, type FinishClient } from './finishRound';
import { saveRoundGames, type SaveGamesClient } from '@/lib/saveRoundGames';
import { useAuth } from './auth';
import { useWatchPartyBroadcast } from './useWatchPartyBroadcast';
import { applyRealtime, applyScore, canScoreFor, uniqueChannelName, withPending, type QueuedScore } from './scoreQueue';
import { addToQueue, readCache, readQueue, writeCache } from './storage';
import { flushRound } from './queueFlusher';
import { scoreFlushDeps } from './scoreSender';
import { pendingFinishMessage } from './finishRound';

type Raw = Omit<RoundData, 'canScore'> & { createdBy: string | null; scorekeeperIds: string[] };

async function fetchRound(roundId: string): Promise<Raw | 'not_found'> {
  const { data: r, error } = await supabase.from('rounds').select('*').eq('id', roundId).maybeSingle();
  if (error) throw error;
  if (!r) return 'not_found';
  const [pl, sc, pr, pb] = await Promise.all([
    supabase.from('players').select('*, profiles:profile_id(avatar_url)').eq('round_id', roundId).order('order_index'),
    supabase.from('scores').select('*').eq('round_id', roundId),
    supabase.from('presses').select('*').eq('round_id', roundId),
    supabase.from('prop_bets').select('*').eq('round_id', roundId).order('hole_number', { ascending: true }),
  ]);
  for (const x of [pl, sc, pr, pb]) if (x.error) throw x.error;
  const presses = (pr.data ?? []).map(p => transformPress(p));
  const propBets: PropBet[] = (pb.data ?? []).map(row => ({
    id: row.id, roundId: row.round_id, type: row.type as PropBet['type'], holeNumber: row.hole_number,
    stakes: row.stakes, description: row.description, winnerId: row.winner_id, createdBy: row.created_by,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  }));
  return {
    round: { ...transformRound(r), presses, createdBy: r.created_by ?? null },
    players: (pl.data ?? []).map(p => transformPlayer(p)),
    scores: (sc.data ?? []).map(s => transformScore(s)),
    presses, propBets,
    createdBy: r.created_by ?? null,
    scorekeeperIds: (r.scorekeeper_ids as string[] | null) ?? [],
  };
}

export function useRound(roundId: string): UseRound {
  const { userId } = useAuth();
  const [raw, setRaw] = useState<Raw | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const hasData = useRef(false);

  const load = useCallback(async () => {
    setError(null);
    const queue = await readQueue(roundId);
    setPendingCount(queue.length);
    try {
      const res = await fetchRound(roundId);
      if (res === 'not_found') { if (!hasData.current) setError('Round not found'); return; }
      await writeCache(roundId, res); // server copy, pending applied on read
      const fresh = await readQueue(roundId);
      setRaw({ ...res, scores: withPending(roundId, res.scores, fresh) });
      setStale(false);
      hasData.current = true;
    } catch {
      setStale(true);
      if (hasData.current) return;
      const cached = (await readCache(roundId)) as Raw | null;
      if (cached?.round) {
        // JSON turned Dates into strings; bring them back so types hold.
        const d = <T extends { createdAt: Date }>(x: T): T => ({ ...x, createdAt: new Date(x.createdAt) });
        const r = cached.round as typeof cached.round & { presses?: { createdAt: Date }[] };
        cached.round = { ...d(r), ...(r.presses ? { presses: r.presses.map(d) } : {}) } as unknown as typeof cached.round;
        if (Array.isArray(cached.presses)) cached.presses = cached.presses.map(d as never) as never;
        if (Array.isArray(cached.propBets)) cached.propBets = cached.propBets.map(d as never) as never;
        setRaw({ ...cached, scorekeeperIds: cached.scorekeeperIds ?? [], createdBy: cached.createdBy ?? null, scores: withPending(roundId, cached.scores, queue) });
        hasData.current = true;
        return;
      }
      setError("Couldn't load this round. Check your signal.");
    }
  }, [roundId]);

  /** Replays the queue (shared per-round lock with the app-wide flusher). */
  const flush = useCallback(async () => {
    await flushRound(roundId, scoreFlushDeps);
    setPendingCount((await readQueue(roundId)).length);
  }, [roundId]);

  useEffect(() => { hasData.current = false; setRaw(null); load().then(flush); }, [load, flush]);

  // Reconnect and foreground: send what's queued, then catch up on what realtime missed.
  useEffect(() => {
    const net = NetInfo.addEventListener(s => { if (s.isConnected) flush().then(load); });
    const app = AppState.addEventListener('change', s => { if (s === 'active') flush().then(load); });
    return () => { net(); app.remove(); };
  }, [flush, load]);

  useEffect(() => {
    const ch = supabase.channel(uniqueChannelName(`round:${roundId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: `round_id=eq.${roundId}` }, p => {
        setRaw(prev => {
          if (!prev) return prev;
          const row = p.eventType === 'DELETE' ? (p.old as { id?: string }) : transformScore(p.new as DbScore);
          return { ...prev, scores: applyRealtime(prev.scores, p.eventType, row) };
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `round_id=eq.${roundId}` }, p => {
        setRaw(prev => {
          if (!prev) return prev;
          let players = prev.players;
          if (p.eventType === 'DELETE') players = players.filter(x => x.id !== (p.old as { id?: string }).id);
          else {
            const np = transformPlayer(p.new as DbPlayer);
            players = [...players.filter(x => x.id !== np.id), np].sort((a, b) => a.orderIndex - b.orderIndex);
          }
          return { ...prev, players };
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'presses', filter: `round_id=eq.${roundId}` }, () => { load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prop_bets', filter: `round_id=eq.${roundId}` }, () => { load(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rounds', filter: `id=eq.${roundId}` }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [roundId, load]);

  const setScore = useCallback((playerId: string, holeNumber: number, strokes: number | null) => {
    setRaw(prev => prev && { ...prev, scores: applyScore(prev.scores, roundId, playerId, holeNumber, strokes) });
    const e: QueuedScore = { roundId, playerId, holeNumber, strokes, at: Date.now() };
    // Queue first, then send: a crash or lost signal mid-save loses nothing.
    addToQueue(e).then(q => { setPendingCount(q.length); return flush(); }).catch(() => setStale(true));
  }, [roundId, flush]);

  const finishRound = useCallback(async (): Promise<WriteResult> => {
    // Never finish with scores still on the phone: settle-up would miss them.
    await flushRound(roundId, scoreFlushDeps).catch(() => {});
    const left = (await readQueue(roundId)).length;
    setPendingCount(left);
    if (left > 0) return { ok: false, message: pendingFinishMessage(left) };
    const res = await finishRoundOnServer(supabase as unknown as FinishClient, roundId);
    if (!res.ok) return { ok: false, message: res.message };
    setRaw(prev => prev && { ...prev, round: { ...prev.round, status: 'complete' } });
    return { ok: true };
  }, [roundId]);

  const saveGames = useCallback(async (games: GameConfig[]): Promise<WriteResult> => {
    let before: GameConfig[] | undefined;
    setRaw(prev => { before = prev?.round.games; return prev && { ...prev, round: { ...prev.round, games } }; });
    const res = await saveRoundGames(supabase as unknown as SaveGamesClient, roundId, games);
    if (res.ok) return { ok: true };
    setRaw(prev => prev && before ? { ...prev, round: { ...prev.round, games: before } } : prev);
    return { ok: false, message: res.message };
  }, [roundId]);

  useWatchPartyBroadcast(
    !!raw && raw.round.status !== 'complete' && raw.scores.length > 0 && canScoreFor(userId, raw.createdBy, raw.scorekeeperIds, raw.players),
    roundId, raw?.round.courseName, raw?.players,
  );

  const state: LoadState<RoundData> = useMemo(() => {
    if (raw) {
      const round = withWolfResults(raw.round, raw.players, raw.scores);
      return {
        status: 'ready', stale,
        data: {
          round, players: raw.players, scores: raw.scores, presses: raw.presses, propBets: raw.propBets,
          canScore: canScoreFor(userId, raw.createdBy, raw.scorekeeperIds, raw.players),
        },
      };
    }
    if (error) return { status: 'error', message: error, retry: () => { load(); } };
    return { status: 'loading' };
  }, [raw, stale, error, userId, load]);

  return { state, setScore, pendingCount, finishRound, saveGames };
}
