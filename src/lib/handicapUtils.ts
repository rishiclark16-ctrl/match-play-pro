import { HoleInfo, Player } from '@/types/golf';

/**
 * Calculate Course Handicap using the USGA WHS formula (2020+):
 * Course Handicap = (Handicap Index × (Slope Rating / 113)) + (Course Rating – Par)
 */
export function calculateCourseHandicap(
  handicapIndex: number,
  slopeRating: number = 113,
  courseRating?: number,
  par?: number
): number {
  const base = (handicapIndex * slopeRating) / 113;
  const ratingAdjustment = (courseRating !== undefined && par !== undefined)
    ? (courseRating - par) : 0;
  return Math.round(base + ratingAdjustment);
}

/** A par this low is a nine-hole card (full courses start around par 54). */
const isNineHolePar = (par: number) => par <= 45;

/**
 * Course handicap for the round's holes, before rounding.
 *
 * The rating and par on a round don't always cover the same number of holes: a
 * 9-hole round stores the tee's 18-hole rating (72) beside the par of nine holes (36),
 * and reading "rating minus par" straight off that gave every player with a handicap
 * about 18 extra strokes. Both are put on the same footing first, then scaled to the
 * holes being played.
 */
export function exactCourseHandicap(
  handicapIndex: number,
  slopeRating: number = 113,
  holes: 9 | 18 = 18,
  courseRating?: number,
  par?: number
): number {
  const base = (handicapIndex * slopeRating) / 113;
  let adjustment = 0;
  if (courseRating && par) {
    // No real course rates 40% above or 30% below its own par.
    const rating = courseRating > par * 1.4 ? courseRating / 2 : courseRating < par * 0.7 ? courseRating * 2 : courseRating;
    const parHoles = isNineHolePar(par) ? 9 : 18;
    adjustment = (rating - par) * (holes / parHoles);
  }
  return (holes === 9 ? base / 2 : base) + adjustment;
}

/** Calculate Playing Handicap: the course handicap for 9 or 18 holes, rounded once. */
export function calculatePlayingHandicap(
  handicapIndex: number,
  slopeRating: number = 113,
  holes: 9 | 18 = 18,
  courseRating?: number,
  par?: number
): number {
  // `|| 0` turns -0 into 0.
  return Math.round(exactCourseHandicap(handicapIndex, slopeRating, holes, courseRating, par)) || 0;
}

/**
 * Distribute handicap strokes across holes based on hole handicap ratings
 * Strokes are assigned starting from the hardest hole (handicap 1)
 */
export function getStrokesPerHole(
  playingHandicap: number,
  holeInfo: HoleInfo[]
): Map<number, number> {
  const strokesMap = new Map<number, number>();
  
  // Initialize all holes with 0 strokes
  holeInfo.forEach(hole => strokesMap.set(hole.number, 0));

  if (playingHandicap === 0) return strokesMap;
  if (holeInfo.length === 0) return strokesMap;

  // Plus handicap (negative value): player GIVES BACK strokes
  // Strokes are added (penalty) starting from the easiest holes (highest SI) counting down
  if (playingHandicap < 0) {
    const absStrokes = Math.abs(playingHandicap);
    // Sort holes by handicap rating DESCENDING (easiest first = highest SI)
    const sortedByEasiest = [...holeInfo].sort((a, b) => {
      const aHcp = a.handicap ?? a.number;
      const bHcp = b.handicap ?? b.number;
      return bHcp - aHcp; // descending = easiest first
    });

    let remaining = absStrokes;
    let round = 0;
    while (remaining > 0) {
      for (const hole of sortedByEasiest) {
        if (remaining <= 0) break;
        const currentStrokes = strokesMap.get(hole.number) || 0;
        if (Math.abs(currentStrokes) === round) {
          strokesMap.set(hole.number, currentStrokes - 1); // negative = penalty
          remaining--;
        }
      }
      round++;
    }
    return strokesMap;
  }

  // Sort holes by handicap rating (1 = hardest, gets stroke first)
  // If no handicap rating, use hole number as fallback
  const sortedHoles = [...holeInfo].sort((a, b) => {
    const aHcp = a.handicap ?? a.number;
    const bHcp = b.handicap ?? b.number;
    return aHcp - bHcp;
  });
  
  let remainingStrokes = playingHandicap;
  let round = 0;
  
  // Distribute strokes - go through sorted holes, giving one stroke per pass
  while (remainingStrokes > 0) {
    for (const hole of sortedHoles) {
      if (remainingStrokes <= 0) break;
      
      const currentStrokes = strokesMap.get(hole.number) || 0;
      // Only add stroke if we're on the right round (allows for 2+ strokes on very high handicaps)
      if (currentStrokes === round) {
        strokesMap.set(hole.number, currentStrokes + 1);
        remainingStrokes--;
      }
    }
    round++;
  }
  
  return strokesMap;
}

/**
 * Returns the hole numbers (sorted ascending) where a player receives a stroke,
 * based on their playing handicap and the course stroke index (SI).
 * e.g. a 5-handicap gets strokes on the 5 holes with SI 1–5.
 */
export function getStrokeHoles(
  playingHandicap: number,
  holeInfo: HoleInfo[]
): number[] {
  if (playingHandicap <= 0) return [];
  const strokesMap = getStrokesPerHole(playingHandicap, holeInfo);
  return Array.from(strokesMap.entries())
    .filter(([, strokes]) => strokes > 0)
    .map(([holeNumber]) => holeNumber)
    .sort((a, b) => a - b);
}

/**
 * Calculate net score for a single hole
 */
export function calculateNetScore(
  grossScore: number,
  handicapStrokes: number
): number {
  return grossScore - handicapStrokes;
}

/**
 * Calculate total net strokes from gross strokes
 */
export function calculateTotalNetStrokes(
  totalGrossStrokes: number,
  playingHandicap: number,
  holesPlayed: number,
  totalHoles: 9 | 18
): number {
  // Prorate handicap if not all holes played
  const proratedHandicap = Math.round((playingHandicap * holesPlayed) / totalHoles);
  return totalGrossStrokes - proratedHandicap;
}

/**
 * Format handicap display string
 * - Negative internal value (-3) = plus handicap, displays as "+3"
 * - Positive internal value (5) = regular handicap, displays as "5"
 * - Zero = scratch
 */
export function formatHandicap(handicap: number | null | undefined): string {
  if (handicap === undefined || handicap === null) return '–';
  if (handicap === 0) return 'Scr';
  // Plus handicaps are stored as negative, display with + sign
  if (handicap < 0) return `+${Math.abs(handicap)}`;
  return `${handicap}`;
}

/**
 * Get a description of strokes received
 */
export function getStrokesDescription(playingHandicap: number): string {
  if (playingHandicap === 0) return 'Scratch';
  if (playingHandicap === 1) return '1 stroke';
  return `${playingHandicap} strokes`;
}

/**
 * Get strokes per hole for manual mode
 * Same distribution logic as auto mode, but uses manually entered strokes directly
 */
export function getManualStrokesPerHole(
  manualStrokes: number,
  holeInfo: HoleInfo[]
): Map<number, number> {
  return getStrokesPerHole(manualStrokes, holeInfo);
}

// ============================================================================
// MATCH PLAY DIFFERENTIAL HANDICAP FUNCTIONS
// ============================================================================

export interface MatchPlayHandicapInfo {
  lowerPlayerId: string;
  higherPlayerId: string;
  lowerPlayerName: string;
  higherPlayerName: string;
  strokesGiven: number;
  lowerCourseHandicap: number;
  higherCourseHandicap: number;
}

/**
 * Calculate strokes given between two players for match play
 * The lower handicap player gives strokes to the higher handicap player
 * based on the DIFFERENCE in their course handicaps.
 * 
 * Example: Jack (course hcp 9) vs Tim (course hcp 13)
 * Jack gives Tim 4 strokes (13 - 9 = 4)
 * Those strokes go on hole handicaps 1, 2, 3, 4 (hardest 4 holes)
 */
export function calculateMatchPlayStrokes(
  player1: { id: string; name: string; handicap?: number; manualStrokes?: number },
  player2: { id: string; name: string; handicap?: number; manualStrokes?: number },
  slopeRating: number = 113,
  holes: 9 | 18 = 18,
  handicapMode: 'auto' | 'manual' = 'auto',
  courseRating?: number,
  par?: number
): MatchPlayHandicapInfo {
  let p1CourseHcp: number;
  let p2CourseHcp: number;

  if (handicapMode === 'manual') {
    // In manual mode, use the manualStrokes directly as the "course handicap"
    p1CourseHcp = player1.manualStrokes ?? 0;
    p2CourseHcp = player2.manualStrokes ?? 0;
  } else {
    // In auto mode, calculate course handicap from handicap index
    p1CourseHcp = player1.handicap !== undefined
      ? calculatePlayingHandicap(player1.handicap, slopeRating, holes, courseRating, par)
      : 0;
    p2CourseHcp = player2.handicap !== undefined
      ? calculatePlayingHandicap(player2.handicap, slopeRating, holes, courseRating, par)
      : 0;
  }

  // Determine who gives and who receives strokes
  if (p1CourseHcp <= p2CourseHcp) {
    return {
      lowerPlayerId: player1.id,
      higherPlayerId: player2.id,
      lowerPlayerName: player1.name,
      higherPlayerName: player2.name,
      strokesGiven: p2CourseHcp - p1CourseHcp,
      lowerCourseHandicap: p1CourseHcp,
      higherCourseHandicap: p2CourseHcp,
    };
  } else {
    return {
      lowerPlayerId: player2.id,
      higherPlayerId: player1.id,
      lowerPlayerName: player2.name,
      higherPlayerName: player1.name,
      strokesGiven: p1CourseHcp - p2CourseHcp,
      lowerCourseHandicap: p2CourseHcp,
      higherCourseHandicap: p1CourseHcp,
    };
  }
}

/**
 * Build a strokes map for match play with DIFFERENTIAL strokes
 * Only the higher handicap player receives strokes
 * The lower handicap player gets 0 strokes on all holes
 * 
 * Returns: Map<playerId, Map<holeNumber, strokesReceived>>
 */
export function buildMatchPlayStrokesMap(
  matchInfo: MatchPlayHandicapInfo,
  holeInfo: HoleInfo[]
): Map<string, Map<number, number>> {
  const map = new Map<string, Map<number, number>>();
  
  // Lower handicap player gets 0 strokes on all holes
  const lowerPlayerMap = new Map<number, number>();
  holeInfo.forEach(hole => lowerPlayerMap.set(hole.number, 0));
  map.set(matchInfo.lowerPlayerId, lowerPlayerMap);
  
  // Higher handicap player gets the differential strokes distributed
  const higherPlayerMap = getStrokesPerHole(matchInfo.strokesGiven, holeInfo);
  map.set(matchInfo.higherPlayerId, higherPlayerMap);
  
  return map;
}

// ============================================================================
// MIXED TEES
// ============================================================================

/**
 * Convenience wrapper for per-player adjusted handicap with their specific tee.
 * Formula: (handicapIndex × teeSlope / 113) + (teeRating − teePar)
 * This is identical to calculatePlayingHandicap — provided for semantic clarity.
 */
export function calculateAdjustedHandicap(
  handicapIndex: number,
  teeSlope: number,
  teeRating: number,
  teePar: number,
  holes: 9 | 18 = 18
): number {
  return calculatePlayingHandicap(handicapIndex, teeSlope, holes, teeRating, teePar);
}

/**
 * Build strokes map for stroke play (each player uses their full course handicap)
 * This is for net stroke play competitions where everyone's net is compared
 */
export function buildStrokePlayStrokesMap(
  players: Array<{ id: string; handicap?: number; manualStrokes?: number }>,
  holeInfo: HoleInfo[],
  slopeRating: number = 113,
  holes: 9 | 18 = 18,
  handicapMode: 'auto' | 'manual' = 'auto',
  courseRating?: number,
  par?: number
): Map<string, Map<number, number>> {
  const map = new Map<string, Map<number, number>>();

  for (const player of players) {
    let courseHcp: number;

    if (handicapMode === 'manual') {
      courseHcp = player.manualStrokes ?? 0;
    } else {
      courseHcp = player.handicap !== undefined
        ? calculatePlayingHandicap(player.handicap, slopeRating, holes, courseRating, par)
        : 0;
    }
    
    const playerStrokesMap = getStrokesPerHole(courseHcp, holeInfo);
    map.set(player.id, playerStrokesMap);
  }
  
  return map;
}
