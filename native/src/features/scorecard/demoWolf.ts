/**
 * Offline Wolf foursome for `/round/demo-wolf` (Maestro flow 04, previews).
 * Holes 1-3 are scored with the wolf's pick recorded; hole 4 is empty, so the card
 * opens on it with the Wolf pick bar (Tim is the wolf: seat 4).
 */
import type { RoundData } from '../../data/contracts';
import type { GameConfig, WolfPick } from '@/types/golf';
import { demoRoundData } from './demo';

export const DEMO_WOLF_ROUND_ID = 'demo-wolf';

const SCORES: Record<string, number[]> = {
  p1: [3, 4, 4], // Sam wolf on 1 (lone, wins)
  p2: [4, 4, 4], // Jack wolf on 2 (with James, wins)
  p3: [4, 4, 5], // James wolf on 3 (lone, loses)
  p4: [4, 5, 4],
};

export function demoWolfRoundData(): RoundData {
  const base = demoRoundData(0);
  const picks: WolfPick[] = [
    { holeNumber: 1, wolfId: 'p1', partnerId: null, isBlindWolf: false },
    { holeNumber: 2, wolfId: 'p2', partnerId: 'p3', isBlindWolf: false },
    { holeNumber: 3, wolfId: 'p3', partnerId: null, isBlindWolf: false },
  ];
  const wolf: GameConfig = { id: 'wolf-demo', type: 'wolf', stakes: 2, useNet: false, carryover: false, wolfPicks: picks };
  const scores = Object.entries(SCORES).flatMap(([playerId, strokes]) =>
    strokes.map((s, i) => ({ id: `${playerId}-${i + 1}`, roundId: base.round.id, playerId, holeNumber: i + 1, strokes: s })));
  return {
    ...base,
    round: { ...base.round, id: DEMO_WOLF_ROUND_ID, games: [wolf], teams: undefined },
    scores, presses: [], propBets: [], canScore: true,
  } as RoundData;
}
