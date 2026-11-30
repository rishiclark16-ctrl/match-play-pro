import type { Round, Player, Score, GameConfig } from '@/types/golf';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
import { gameIsNet } from './net';
import { resolveWolfResults } from './wolf';

/**
 * Fill in `wolfResults` on every Wolf game that records picks (`wolfPicks`), from the
 * picks and the current scores. The money code (live tracker, preview, settle-up,
 * dashboard) reads `game.wolfResults`, so the round data hooks apply this to the round
 * they hand out: a pick or a corrected score re-scores the hole everywhere.
 *
 * Games without `wolfPicks` that already carry `wolfResults` keep them. Returns the same
 * round object when there is no such Wolf game.
 */
export function withWolfResults<R extends Round | null>(round: R, players: Player[], scores: Score[]): R {
  if (!round || !round.games?.some(isWolfWithPicks)) return round;

  let strokes: Map<string, Map<number, number>> | undefined;
  const strokesMap = () => {
    if (strokes) return strokes;
    strokes = new Map();
    for (const p of buildPlayersWithScores(round, players, scores)) {
      if (p.strokesPerHole) strokes.set(p.id, p.strokesPerHole);
    }
    return strokes;
  };

  const games = round.games.map(g => {
    if (!isWolfWithPicks(g)) return g;
    const net = gameIsNet(g) ? strokesMap() : undefined;
    const { results } = resolveWolfResults({
      picks: g.wolfPicks ?? [],
      players,
      scores,
      holeInfo: round.holeInfo ?? [],
      carryover: g.carryover ?? false,
      strokesPerHole: net && net.size > 0 ? net : undefined,
      blindMultiplier: g.blindWolfMultiplier ?? 2,
    });
    return { ...g, wolfResults: results };
  });
  return { ...round, games };
}

/** Wolf games scored from recorded picks: any with `wolfPicks`, or with no stored results. */
export function isWolfWithPicks(g: GameConfig): boolean {
  return g.type === 'wolf' && (Array.isArray(g.wolfPicks) || !g.wolfResults?.length);
}
