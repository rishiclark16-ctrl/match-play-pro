/**
 * The QA foursome (golden round 6): net $20 fourball match + $2 Sixes.
 * Used as the default round until the data layer lands.
 */
import { goldenCases } from '../../engine/goldenRounds';
import type { RoundData } from '../../data/contracts';

export const DEMO_ROUND_ID = 'demo-qa';
/** Holes scored in the demo (opens on the next one). */
export const DEMO_SCORED_THROUGH = 11;

export function demoRoundData(scoredThrough = DEMO_SCORED_THROUGH): RoundData {
  const c = goldenCases().find(g => g.name.startsWith('Sixes + team match'))!;
  const yards = [402, 521, 388, 176, 445, 410, 162, 540, 395, 380, 425, 150, 555, 401, 372, 188, 418, 530];
  return {
    round: { ...c.round, id: DEMO_ROUND_ID, courseName: 'Sonoma Golf Club', holeInfo: c.round.holeInfo.map((h, i) => ({ ...h, yardage: yards[i] })) },
    players: c.players,
    scores: c.scores.filter(s => s.holeNumber <= scoredThrough),
    presses: [], propBets: [], canScore: true,
  };
}

/** Full card: settles to the golden totals (Sam +$22). */
export function demoCompleteData(): RoundData { return demoRoundData(18); }
