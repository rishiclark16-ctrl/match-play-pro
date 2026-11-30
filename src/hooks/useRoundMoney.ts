import { useMemo } from 'react';
import { Round, Player, Score, Press } from '@/types/golf';
import { PropBet } from '@/types/betting';
import { computeRoundMoney, type RoundMoney } from '@/lib/games/roundMoney';

interface UseRoundMoneyOptions {
  round: Round | null;
  players: Player[];
  scores: Score[];
  presses?: Press[];
  propBets?: PropBet[];
  /** Live view through this hole; omitted = final settlement. */
  throughHole?: number;
}

/** The round's money (computeRoundMoney), memoised. Null until the round and players load. */
export function useRoundMoney({ round, players, scores, presses, propBets, throughHole }: UseRoundMoneyOptions): RoundMoney | null {
  return useMemo(() => {
    if (!round || players.length === 0) return null;
    return computeRoundMoney({ round, players, scores, presses, propBets, throughHole });
  }, [round, players, scores, presses, propBets, throughHole]);
}
