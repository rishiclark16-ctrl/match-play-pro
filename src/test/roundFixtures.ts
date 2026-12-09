/**
 * Test helpers for money tests: a minimal Round, and the live tracker called the way
 * older tests did (players, scores, games, holes, presses, through hole).
 */
import type { GameConfig, HoleInfo, Player, Press, Round, Score } from '@/types/golf';
import type { PropBet } from '@/types/betting';
import { calculateLiveMoney } from '@/lib/games/moneyTracker';

export function mkRound(games: GameConfig[], holeInfo: HoleInfo[], extra: Partial<Round> = {}): Round {
  return {
    id: 'r1', courseId: 'c1', courseName: 'Test GC', holes: holeInfo.length <= 9 ? 9 : 18,
    strokePlay: true, matchPlay: false, status: 'active', createdAt: new Date('2026-11-01'), joinCode: 'TEST',
    holeInfo, games, presses: [], slope: 113, ...extra,
  };
}

export function liveMoney(
  players: Player[], scores: Score[], games: GameConfig[], holeInfo: HoleInfo[], presses: Press[],
  upToHole: number, previousMoney?: Map<string, number>, propBets?: PropBet[],
) {
  return calculateLiveMoney({ round: mkRound(games, holeInfo, { presses }), players, scores, propBets }, upToHole, previousMoney);
}
