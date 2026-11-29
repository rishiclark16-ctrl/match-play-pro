import { useMemo } from 'react';
import { Round, Score, Player } from '@/types/golf';
import { PropBet } from '@/types/betting';
import { NetSettlement } from '@/lib/games/settlement';
import { computeRoundMoney } from '@/lib/games/roundMoney';

interface UseSettlementPreviewOptions {
  round: Round | null;
  playersWithScores: Player[];
  scores: Score[];
  propBets: PropBet[];
}

/**
 * Who pays whom, for the finish overlay: the final settlement from the same
 * calculation the results screen uses (computeRoundMoney), so the preview and
 * settle-up can't disagree.
 */
export function useSettlementPreview({
  round,
  playersWithScores,
  scores,
  propBets,
}: UseSettlementPreviewOptions): NetSettlement[] {
  return useMemo(() => {
    if (!round || playersWithScores.length < 2) return [];
    return computeRoundMoney({ round, players: playersWithScores, scores, propBets }).settlements;
  }, [round, playersWithScores, scores, propBets]);
}
