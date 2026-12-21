import { useCallback, useMemo, useState } from 'react';
import type { RoundData, UseRound, WriteResult } from '../../data/contracts';
import type { GameConfig } from '../../engine';
import { withWolfResults } from '../../engine';
import { demoRoundData } from './demo';
import { DEMO_WOLF_ROUND_ID, demoWolfRoundData } from './demoWolf';

/** In-memory round with the UseRound contract. Optimistic like the real one; never offline. */
export function useDemoRound(roundId: string): UseRound {
  const [data, setData] = useState<RoundData>(() => (roundId === DEMO_WOLF_ROUND_ID ? demoWolfRoundData() : demoRoundData()));
  const setScore = useCallback((playerId: string, holeNumber: number, strokes: number | null) => {
    setData(d => {
      const rest = d.scores.filter(s => !(s.playerId === playerId && s.holeNumber === holeNumber));
      if (strokes == null) return { ...d, scores: rest };
      return { ...d, scores: [...rest, { id: `${playerId}-${holeNumber}`, roundId: d.round.id, playerId, holeNumber, strokes }] };
    });
  }, []);
  const finishRound = useCallback(async (): Promise<WriteResult> => {
    setData(d => ({ ...d, round: { ...d.round, status: 'complete' } }));
    return { ok: true };
  }, []);
  const saveGames = useCallback(async (games: GameConfig[]): Promise<WriteResult> => {
    setData(d => ({ ...d, round: { ...d.round, games } }));
    return { ok: true };
  }, []);
  const view = useMemo(() => ({ ...data, round: withWolfResults(data.round, data.players, data.scores) }), [data]);
  return { state: { status: 'ready', data: view, stale: false }, setScore, pendingCount: 0, finishRound, saveGames };
}
