import { useMemo } from 'react';
import { Round, Player, Score, PlayerWithScores } from '@/types/golf';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';

interface UsePlayersWithScoresOptions {
  round: Round | null;
  players: Player[];
  scores: Score[];
  isLoading: boolean;
}

/** Players with scores and handicap strokes (see `buildPlayersWithScores`). */
export function usePlayersWithScores({
  round,
  players,
  scores,
  isLoading,
}: UsePlayersWithScoresOptions): PlayerWithScores[] {
  return useMemo(() => {
    if (isLoading && players.length === 0) return [];
    return buildPlayersWithScores(round, players, scores);
  }, [round, players, scores, isLoading]);
}
