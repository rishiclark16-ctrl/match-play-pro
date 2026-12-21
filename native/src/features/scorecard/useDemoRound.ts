import { useCallback, useState } from 'react';
import type { RoundData, UseRound } from '../../data/contracts';
import { demoRoundData } from './demo';

/** In-memory round with the UseRound contract. Optimistic like the real one; never offline. */
export function useDemoRound(_roundId: string): UseRound {
  const [data, setData] = useState<RoundData>(() => demoRoundData());
  const setScore = useCallback((playerId: string, holeNumber: number, strokes: number | null) => {
    setData(d => {
      const rest = d.scores.filter(s => !(s.playerId === playerId && s.holeNumber === holeNumber));
      if (strokes == null) return { ...d, scores: rest };
      return { ...d, scores: [...rest, { id: `${playerId}-${holeNumber}`, roundId: d.round.id, playerId, holeNumber, strokes }] };
    });
  }, []);
  return { state: { status: 'ready', data, stale: false }, setScore, pendingCount: 0 };
}
