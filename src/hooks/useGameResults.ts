import { useMemo } from 'react';
import { Round, Player, Score, Press, PlayerWithScores } from '@/types/golf';
import { computeRoundMoney, type GameResults } from '@/lib/games/roundMoney';

export type { GameResults } from '@/lib/games/roundMoney';

interface UseGameResultsOptions {
  round: Round | null;
  players: Player[];
  scores: Score[];
  presses: Press[];
  /** Kept for callers; players and strokes are built by computeRoundMoney. */
  playersWithScores?: PlayerWithScores[];
}

/**
 * Each game's result for the screens that show games. It comes from the round's
 * money calculation (computeRoundMoney), so the games shown match the money.
 */
export function useGameResults({ round, players, scores, presses }: UseGameResultsOptions): GameResults | null {
  return useMemo(() => {
    if (!round || players.length === 0) return null;
    return computeRoundMoney({ round, players, scores, presses }).results;
  }, [round, players, scores, presses]);
}
