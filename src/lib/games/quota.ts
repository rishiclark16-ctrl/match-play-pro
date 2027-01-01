import { Score, Player, HoleInfo } from '@/types/golf';
import { StrokesPerHoleMap } from './skins';
import { calculateCourseHandicap } from '@/lib/handicapUtils';

/**
 * Quota (Chicago) uses its own point table, NOT standard Stableford.
 * Bogey=1, Par=2, Birdie=4, Eagle=8, Double bogey or worse=0.
 */
export function getQuotaPoints(strokes: number, par: number): number {
  const relativeToPar = strokes - par;
  if (relativeToPar <= -2) return 8;  // Eagle or better
  if (relativeToPar === -1) return 4; // Birdie
  if (relativeToPar === 0) return 2;  // Par
  if (relativeToPar === 1) return 1;  // Bogey
  return 0;                            // Double bogey or worse
}

export interface QuotaStanding {
  playerId: string;
  playerName: string;
  quota: number;
  totalPoints: number;
  overUnder: number;
  earnings: number;
}

export interface QuotaResult {
  standings: QuotaStanding[];
  holesScored: number;
}

// Helper to get net score for a player on a hole
function getNetScore(
  playerId: string,
  holeNumber: number,
  grossStrokes: number,
  strokesPerHole?: StrokesPerHoleMap
): number {
  if (!strokesPerHole) return grossStrokes;
  const playerStrokes = strokesPerHole.get(playerId);
  const holeStrokes = playerStrokes?.get(holeNumber) || 0;
  return grossStrokes - holeStrokes;
}

function quotaOverHolesPlayed(
  scores: Score[], players: Player[], holeInfo: HoleInfo[], unitValue: number, strokes: StrokesPerHoleMap,
): QuotaResult {
  const gross = new Map(scores.map(s => [`${s.playerId}|${s.holeNumber}`, s.strokes]));
  const played = holeInfo.filter(h => players.every(p => gross.has(`${p.id}|${h.number}`)));
  const target = (id: string, holes: HoleInfo[]) =>
    Math.max(2 * holes.length - holes.reduce((sum, h) => sum + (strokes.get(id)?.get(h.number) ?? 0), 0), 0);
  const rows = players.map(p => {
    const totalPoints = played.reduce((sum, h) => sum + getQuotaPoints(gross.get(`${p.id}|${h.number}`)!, h.par), 0);
    return { playerId: p.id, playerName: p.name, quota: target(p.id, holeInfo), totalPoints, overUnder: totalPoints - target(p.id, played) };
  });
  const standings = rows
    .map(a => ({ ...a, earnings: rows.reduce((sum, b) => sum + (a.overUnder - b.overUnder) * unitValue, 0) }))
    .sort((a, b) => b.overUnder - a.overUnder);
  return { standings, holesScored: played.length };
}

export function calculateQuota(
  scores: Score[],
  players: Player[],
  holeInfo: HoleInfo[],
  unitValue: number,
  strokesPerHole?: StrokesPerHoleMap,
  slopeRating: number = 113,
  courseRating?: number,
  coursePar?: number,
  /**
   * 3.10 on: each player's strokes per hole. The target covers only the holes everyone
   * has played (36 points a round, less the strokes on those holes), so a nine, a round
   * that stops early and the live view all compare like with like. Without it the target
   * is always a full 18 holes' worth.
   */
  quotaStrokes?: StrokesPerHoleMap,
): QuotaResult {
  if (quotaStrokes) return quotaOverHolesPlayed(scores, players, holeInfo, unitValue, quotaStrokes);

  const standings: QuotaStanding[] = players.map(p => {
    const handicapIndex = p.handicap ?? 0;
    // Quota uses Course Handicap (not raw Handicap Index) per USGA rules
    const courseHandicap = calculateCourseHandicap(handicapIndex, slopeRating, courseRating, coursePar);
    const quota = Math.max(36 - courseHandicap, 0);
    return {
      playerId: p.id,
      playerName: p.name,
      quota,
      totalPoints: 0,
      overUnder: 0,
      earnings: 0,
    };
  });

  scores.forEach(score => {
    const hole = holeInfo.find(h => h.number === score.holeNumber);
    if (!hole) return;

    const netStrokes = getNetScore(score.playerId, score.holeNumber, score.strokes, strokesPerHole);
    const points = getQuotaPoints(netStrokes, hole.par);
    const standing = standings.find(s => s.playerId === score.playerId);
    if (standing) {
      standing.totalPoints += points;
    }
  });

  // Calculate over/under
  standings.forEach(s => {
    s.overUnder = s.totalPoints - s.quota;
  });

  // Pairwise settlement: each pair settles the difference in over/under
  for (let i = 0; i < standings.length; i++) {
    for (let j = i + 1; j < standings.length; j++) {
      const diff = (standings[i].overUnder - standings[j].overUnder) * unitValue;
      standings[i].earnings += diff;
      standings[j].earnings -= diff;
    }
  }

  // Count unique scored holes
  const scoredHoleNumbers = new Set(
    scores
      .filter(s => holeInfo.some(h => h.number === s.holeNumber))
      .map(s => s.holeNumber)
  );

  return {
    standings: standings.sort((a, b) => b.overUnder - a.overUnder),
    holesScored: scoredHoleNumbers.size,
  };
}
