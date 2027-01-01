import { Player, Score, HoleInfo, GameConfig, WolfPick } from '@/types/golf';

export type { WolfPick } from '@/types/golf';

// Wolf hole result tracking
export interface WolfHoleResult {
  holeNumber: number;
  wolfId: string;                 // Who was the Wolf
  partnerId: string | null;       // Who Wolf picked (null = Lone Wolf)
  isBlindWolf: boolean;           // Declared before anyone hit
  winningTeam: 'wolf' | 'hunters' | 'push';
  points: number;                 // Points for this hole (including carryovers)
}

// Wolf game standings
export interface WolfStanding {
  playerId: string;
  playerName: string;
  totalPoints: number;
  timesAsWolf: number;
  loneWolfWins: number;
  blindWolfWins: number;
  earnings: number;
}

export interface WolfHoleContext {
  wolfId: string;
  wolfName: string;
  partnerId: string | null;
  partnerName: string | null;
  isBlindWolf: boolean;
  isLoneWolf: boolean;
  decisionMade: boolean;
  potValue: number;
  carryovers: number;
  message: string;
}

export interface WolfResult {
  results: WolfHoleResult[];
  standings: WolfStanding[];
  carryover: number;
  holesPlayed: number;
}

/**
 * Determine who is Wolf for a given hole.
 * Supports 3 or 4 players.
 * Optionally uses catch-up mechanic on holes 17-18: lowest-point player becomes wolf.
 */
export function getWolfForHole(
  players: Player[],
  holeNumber: number,
  standings?: WolfStanding[],
): Player | null {
  const n = players.length;
  if (n !== 3 && n !== 4) return null;

  // Sort by orderIndex to ensure consistent rotation
  const sortedPlayers = [...players].sort((a, b) => a.orderIndex - b.orderIndex);

  // Catch-up mechanic: on holes 17-18 (for 18-hole rounds), lowest-point player is wolf.
  // Players tied for last: the earliest in the batting order (seat) among them.
  if (standings && standings.length > 0 && holeNumber >= 17) {
    const seat = (id: string) => sortedPlayers.findIndex(p => p.id === id);
    const inRound = standings.filter(s => seat(s.playerId) >= 0);
    const lowestStanding = [...inRound].sort(
      (a, b) => a.totalPoints - b.totalPoints || seat(a.playerId) - seat(b.playerId)
    )[0];
    const lowestPlayer = lowestStanding && sortedPlayers.find(p => p.id === lowestStanding.playerId);
    if (lowestPlayer) return lowestPlayer;
  }

  // Standard rotation
  const wolfIndex = (holeNumber - 1) % n;
  return sortedPlayers[wolfIndex];
}

// Get hunting order for a hole (Wolf goes last). Supports 3 or 4 players.
export function getHuntingOrder(players: Player[], holeNumber: number, standings?: WolfStanding[]): Player[] {
  const n = players.length;
  if (n !== 3 && n !== 4) return players;

  const wolf = getWolfForHole(players, holeNumber, standings);
  if (!wolf) return players;

  const sortedPlayers = [...players].sort((a, b) => a.orderIndex - b.orderIndex);

  // Hunters tee off in order, Wolf goes last
  const hunters = sortedPlayers.filter(p => p.id !== wolf.id);
  hunters.push(wolf);
  return hunters;
}

// Calculate Wolf result for a completed hole. Supports 3 or 4 players.
export function calculateWolfHoleResult(
  holeNumber: number,
  wolfId: string,
  partnerId: string | null,
  isBlindWolf: boolean,
  scores: Score[],
  players: Player[],
  par: number,
  useNet: boolean = false,
  strokesPerHole?: Map<string, Map<number, number>>,
  carryover: number = 0,
  blindMultiplier: number = 2
): WolfHoleResult | null {
  const n = players.length;
  if (n !== 3 && n !== 4) return null;
  const holeScores = scores.filter(s => s.holeNumber === holeNumber);
  if (holeScores.length !== n) return null;
  
  const wolf = players.find(p => p.id === wolfId);
  if (!wolf) return null;
  
  const isLoneWolf = partnerId === null;
  
  // Get net scores if using handicaps
  const getNetScore = (playerId: string) => {
    const score = holeScores.find(s => s.playerId === playerId);
    if (!score) return 999;
    
    if (useNet && strokesPerHole) {
      const playerStrokes = strokesPerHole.get(playerId);
      const strokesThisHole = playerStrokes?.get(holeNumber) || 0;
      return score.strokes - strokesThisHole;
    }
    return score.strokes;
  };
  
  const wolfNetScore = getNetScore(wolfId);
  
  if (isLoneWolf) {
    // Lone Wolf: Wolf vs all 3 hunters
    // Wolf wins if they have the lowest score
    const hunterIds = players.filter(p => p.id !== wolfId).map(p => p.id);
    const hunterScores = hunterIds.map(id => getNetScore(id));
    const bestHunterScore = Math.min(...hunterScores);
    
    let winningTeam: 'wolf' | 'hunters' | 'push';
    if (wolfNetScore < bestHunterScore) {
      winningTeam = 'wolf';
    } else if (wolfNetScore > bestHunterScore) {
      winningTeam = 'hunters';
    } else {
      winningTeam = 'push';
    }
    
    // Points scale by hunter count: 4 per hunter (3-player: 2 hunters, 4-player: 3 hunters)
    const hunterCount = n - 1;
    const basePoints = isBlindWolf ? 4 * (blindMultiplier > 0 ? blindMultiplier : 2) : 4;
    const totalPoints = basePoints * hunterCount + carryover;
    
    return {
      holeNumber,
      wolfId,
      partnerId: null,
      isBlindWolf,
      winningTeam,
      points: winningTeam === 'push' ? 0 : totalPoints,
    };
  } else {
    // 2v2: Wolf + Partner vs 2 Hunters
    const partner = players.find(p => p.id === partnerId);
    if (!partner) return null;
    
    const partnerNetScore = getNetScore(partnerId);
    const wolfTeamBest = Math.min(wolfNetScore, partnerNetScore);
    
    const hunterIds = players.filter(p => p.id !== wolfId && p.id !== partnerId).map(p => p.id);
    const hunterScores = hunterIds.map(id => getNetScore(id));
    const hunterTeamBest = Math.min(...hunterScores);
    
    let winningTeam: 'wolf' | 'hunters' | 'push';
    if (wolfTeamBest < hunterTeamBest) {
      winningTeam = 'wolf';
    } else if (wolfTeamBest > hunterTeamBest) {
      winningTeam = 'hunters';
    } else {
      winningTeam = 'push';
    }
    
    // Points: 2v2 = 2 points per player (4 total per team)
    const totalPoints = 2 * 2 + carryover; // 2 players * 2 points
    
    return {
      holeNumber,
      wolfId,
      partnerId,
      isBlindWolf: false, // Can't be blind wolf in 2v2
      winningTeam,
      points: winningTeam === 'push' ? 0 : totalPoints,
    };
  }
}

// Calculate current Wolf standings
export function calculateWolfStandings(
  results: WolfHoleResult[],
  players: Player[],
  stakes: number
): WolfStanding[] {
  const standings: WolfStanding[] = players.map(p => ({
    playerId: p.id,
    playerName: p.name,
    totalPoints: 0,
    timesAsWolf: 0,
    loneWolfWins: 0,
    blindWolfWins: 0,
    earnings: 0,
  }));

  // Accumulate raw (un-divided) lone-wolf hunter points separately to avoid
  // floating-point drift from dividing by 3 on every hole. We divide once at
  // the end and snap to the nearest integer with Math.round().
  const rawLoneWolfHunterPoints = new Map<string, number>(
    players.map(p => [p.id, 0])
  );

  results.forEach(result => {
    const wolfStanding = standings.find(s => s.playerId === result.wolfId);
    if (wolfStanding) {
      wolfStanding.timesAsWolf++;
    }

    if (result.winningTeam === 'push') return;

    const isLoneWolf = result.partnerId === null;

    if (result.winningTeam === 'wolf') {
      // Wolf team wins
      if (isLoneWolf) {
        // Lone Wolf wins from all hunters
        const wolf = standings.find(s => s.playerId === result.wolfId);
        if (wolf) {
          wolf.totalPoints += result.points;
          wolf.loneWolfWins++;
          if (result.isBlindWolf) wolf.blindWolfWins++;
        }

        // Accumulate raw hunter loss (divide by 3 once at the end)
        standings.forEach(s => {
          if (s.playerId !== result.wolfId) {
            rawLoneWolfHunterPoints.set(
              s.playerId,
              (rawLoneWolfHunterPoints.get(s.playerId) ?? 0) - result.points
            );
          }
        });
      } else {
        // 2v2 Wolf team wins
        const wolf = standings.find(s => s.playerId === result.wolfId);
        const partner = standings.find(s => s.playerId === result.partnerId);

        if (wolf) wolf.totalPoints += result.points / 2;
        if (partner) partner.totalPoints += result.points / 2;

        // Hunters lose. In 3-player Wolf a partnered hole is 2-v-1, so the lone hunter
        // covers both winners: hunter share = (2 × points/2) / hunterSize keeps it zero-sum.
        const hunterShareW = result.points / (players.length - 2);
        standings.forEach(s => {
          if (s.playerId !== result.wolfId && s.playerId !== result.partnerId) {
            s.totalPoints -= hunterShareW;
          }
        });
      }
    } else {
      // Hunters win
      if (isLoneWolf) {
        // Lone Wolf loses to all hunters
        const wolf = standings.find(s => s.playerId === result.wolfId);
        if (wolf) wolf.totalPoints -= result.points;

        // Accumulate raw hunter win (divide by 3 once at the end)
        standings.forEach(s => {
          if (s.playerId !== result.wolfId) {
            rawLoneWolfHunterPoints.set(
              s.playerId,
              (rawLoneWolfHunterPoints.get(s.playerId) ?? 0) + result.points
            );
          }
        });
      } else {
        // 2v2 Hunters win
        const wolf = standings.find(s => s.playerId === result.wolfId);
        const partner = standings.find(s => s.playerId === result.partnerId);

        if (wolf) wolf.totalPoints -= result.points / 2;
        if (partner) partner.totalPoints -= result.points / 2;

        // Hunters win (same zero-sum split as above)
        const hunterShareH = result.points / (players.length - 2);
        standings.forEach(s => {
          if (s.playerId !== result.wolfId && s.playerId !== result.partnerId) {
            s.totalPoints += hunterShareH;
          }
        });
      }
    }
  });

  // Apply accumulated lone-wolf hunter points divided by hunter count.
  // Shares are whole points; any remainder is distributed with a largest-remainder pass
  // so the hunters' total equals exactly what the wolf won or lost (Notion 09.2 M6).
  const hunterCount = players.length - 1; // 2 for 3-player, 3 for 4-player
  const shares = standings.map(s => {
    const raw = rawLoneWolfHunterPoints.get(s.playerId) ?? 0;
    const exact = raw / hunterCount;
    return { s, raw, base: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  // Every lone-wolf hole adds ±points to each of the hunterCount hunters, so the sum of raw
  // values is hunterCount × (what the wolf lost), and target is always a whole number.
  const target = Math.round(shares.reduce((sum, x) => sum + x.raw, 0) / hunterCount);
  let remainder = target - shares.reduce((sum, x) => sum + x.base, 0);
  // Largest fractional part first; ties broken by seat order for determinism.
  shares
    .map((x, i) => ({ x, i }))
    .sort((a, b) => b.x.frac - a.x.frac || a.i - b.i)
    .forEach(({ x }) => {
      if (remainder > 0 && x.frac > 0) { x.base += 1; remainder -= 1; }
    });
  shares.forEach(x => { if (x.raw !== 0 || x.base !== 0) x.s.totalPoints += x.base; });

  // Calculate earnings
  standings.forEach(s => {
    s.earnings = Math.round(s.totalPoints * stakes * 100) / 100;
  });

  return standings.sort((a, b) => b.totalPoints - a.totalPoints);
}

// Calculate full Wolf result
export function calculateWolf(
  scores: Score[],
  players: Player[],
  results: WolfHoleResult[],
  stakes: number,
  carryover: boolean,
  totalHoles: number
): WolfResult {
  // Points riding on the next hole: pushes since the last decided hole (a decided hole
  // already won the earlier carry, see resolveWolfResults).
  let currentCarryover = 0;
  if (carryover) {
    [...results].sort((a, b) => a.holeNumber - b.holeNumber).forEach(r => {
      currentCarryover = r.winningTeam === 'push' ? currentCarryover + WOLF_CARRY_POINTS : 0;
    });
  }
  
  return {
    results,
    standings: calculateWolfStandings(results, players, stakes),
    carryover: currentCarryover,
    holesPlayed: results.length,
  };
}

// Get hole context for HoleSummary.
// With `picks` (rounds that record the wolf's pick on the scorecard) the decision comes
// from the pick and the wolf from the pick or the rotation incl. the 17-18 catch-up;
// without them it falls back to the results list (older callers and tests).
export function getWolfHoleContext(
  players: Player[],
  currentHole: number,
  results: WolfHoleResult[],
  stakes: number,
  carryoverEnabled: boolean,
  opts: { picks?: WolfPick[]; totalHoles?: number } = {}
): WolfHoleContext | null {
  if (players.length !== 3 && players.length !== 4) return null;

  const pick = opts.picks?.find(p => p.holeNumber === currentHole);
  const wolf = (pick && players.find(p => p.id === pick.wolfId))
    || wolfForHole(players, currentHole, results, opts.totalHoles ?? 18);
  if (!wolf) return null;

  const decision: { partnerId: string | null; isBlindWolf: boolean } | undefined = opts.picks
    ? pick
    : results.find(r => r.holeNumber === currentHole);

  const carryovers = carryoverEnabled ? carriedPushesBefore(results, currentHole) : 0;

  const baseValue = stakes * WOLF_CARRY_POINTS; // Base pot value
  const potValue = baseValue + (carryovers * baseValue);
  const first = (p?: Player | null) => p?.name.split(' ')[0] ?? null;

  if (decision) {
    const partner = decision.partnerId ? players.find(p => p.id === decision.partnerId) : null;
    return {
      wolfId: wolf.id,
      wolfName: first(wolf) ?? '',
      partnerId: decision.partnerId,
      partnerName: first(partner),
      isBlindWolf: decision.isBlindWolf,
      isLoneWolf: decision.partnerId === null,
      decisionMade: true,
      potValue,
      carryovers,
      message: decision.isBlindWolf
        ? '🐺 Blind Wolf!'
        : decision.partnerId
          ? `Partnered with ${first(partner)}`
          : '🐺 Lone Wolf!',
    };
  }

  return {
    wolfId: wolf.id,
    wolfName: first(wolf) ?? '',
    partnerId: null,
    partnerName: null,
    isBlindWolf: false,
    isLoneWolf: false,
    decisionMade: false,
    potValue,
    carryovers,
    message: `${first(wolf)} is Wolf`,
  };
}

// ── Recorded picks ───────────────────────────────────────────────────────────
//
// The scorekeeper records the wolf's pick on each hole (`GameConfig.wolfPicks`). The
// hole results (`wolfResults`, which the money code reads) are derived from the picks
// and the scores by `resolveWolfResults`, so a corrected score re-scores the hole.

/** Points a pushed hole carries to the next decided hole (when carryovers are on). */
export const WOLF_CARRY_POINTS = 4;

/** Pushes since the last decided hole before `holeNumber`. */
function carriedPushesBefore(results: WolfHoleResult[], holeNumber: number): number {
  let carried = 0;
  [...results]
    .filter(r => r.holeNumber < holeNumber)
    .sort((a, b) => a.holeNumber - b.holeNumber)
    .forEach(r => { carried = r.winningTeam === 'push' ? carried + 1 : 0; });
  return carried;
}

/** True on a catch-up hole: 17 or 18 of an 18-hole round. */
export function isWolfCatchUpHole(holeNumber: number, totalHoles: number): boolean {
  return totalHoles >= 18 && holeNumber >= 17;
}

/**
 * Who is the wolf on a hole: the batting-order rotation, except on 17 and 18 of an
 * 18-hole round, where the player in last place on points (from the holes counted
 * before this one) is the wolf. Tied for last: the earliest seat among them.
 */
export function wolfForHole(
  players: Player[],
  holeNumber: number,
  results: WolfHoleResult[],
  totalHoles: number,
): Player | null {
  if (isWolfCatchUpHole(holeNumber, totalHoles)) {
    const before = results.filter(r => r.holeNumber < holeNumber);
    return getWolfForHole(players, holeNumber, calculateWolfStandings(before, players, 1));
  }
  return getWolfForHole(players, holeNumber);
}

/** A pick is usable when the wolf and partner are in the round and blind means alone. */
export function isValidWolfPick(pick: WolfPick, players: Player[]): boolean {
  const ids = new Set(players.map(p => p.id));
  if (!ids.has(pick.wolfId)) return false;
  if (pick.partnerId === null) return true;
  return !pick.isBlindWolf && pick.partnerId !== pick.wolfId && ids.has(pick.partnerId);
}

export interface WolfResolution {
  /** Scored holes with a pick, in hole order (the money reads these). */
  results: WolfHoleResult[];
  /** Holes where every player has a score but no pick is recorded: left out of the money. */
  pickNeeded: number[];
}

/**
 * Hole results from the recorded picks and the scores.
 *
 * - A hole counts once every player has a score AND a valid pick is recorded.
 * - A fully scored hole with no (valid) pick is "pick needed": it is left out of the
 *   money, and a carry from an earlier push waits for the next counted hole.
 * - With carryovers on, each push adds WOLF_CARRY_POINTS to the next counted hole.
 */
export function resolveWolfResults({
  picks,
  players,
  scores,
  holeInfo,
  carryover,
  strokesPerHole,
  blindMultiplier = 2,
  tiesMultiply = false,
}: {
  picks: WolfPick[];
  players: Player[];
  scores: Score[];
  holeInfo: HoleInfo[];
  carryover: boolean;
  strokesPerHole?: Map<string, Map<number, number>>;
  blindMultiplier?: number;
  /**
   * With carryovers on, a tied hole doubles the next one (3.10 on). Before, it added a
   * fixed number of points, which doubled a partner hole but not a lone wolf's.
   */
  tiesMultiply?: boolean;
}): WolfResolution {
  const results: WolfHoleResult[] = [];
  const pickNeeded: number[] = [];
  if (players.length !== 3 && players.length !== 4) return { results, pickNeeded };

  const playerIds = new Set(players.map(p => p.id));
  const roundScores = scores.filter(s => playerIds.has(s.playerId));
  let carry = 0;
  let ties = 0;

  for (const hole of [...holeInfo].sort((a, b) => a.number - b.number)) {
    const holeScores = roundScores.filter(s => s.holeNumber === hole.number);
    const allScored = players.every(p => holeScores.some(s => s.playerId === p.id));
    if (!allScored) continue;

    const pick = picks.find(p => p.holeNumber === hole.number);
    const result = pick && isValidWolfPick(pick, players)
      ? calculateWolfHoleResult(
          hole.number, pick.wolfId, pick.partnerId, pick.isBlindWolf,
          holeScores, players, hole.par, !!strokesPerHole, strokesPerHole,
          carryover && !tiesMultiply ? carry : 0, blindMultiplier,
        )
      : null;
    if (!result) {
      pickNeeded.push(hole.number);
      continue;
    }
    results.push(carryover && tiesMultiply && ties > 0 ? { ...result, points: result.points * (1 + ties) } : result);
    carry = result.winningTeam === 'push' ? carry + WOLF_CARRY_POINTS : 0;
    ties = result.winningTeam === 'push' ? ties + 1 : 0;
  }

  return { results, pickNeeded };
}

/** Holes that are fully scored but have no recorded pick. Needs no handicap strokes. */
export function wolfPickNeededHoles(
  game: Pick<GameConfig, 'wolfPicks'>,
  players: Player[],
  scores: Score[],
  holeInfo: HoleInfo[],
): number[] {
  return resolveWolfResults({
    picks: game.wolfPicks ?? [],
    players,
    scores,
    holeInfo,
    carryover: false,
  }).pickNeeded;
}

/** Record (or replace) the pick for a hole on the wolf game. Other games are untouched. */
export function applyWolfPick(games: GameConfig[], gameId: string, pick: WolfPick): GameConfig[] {
  return games.map(g => {
    if (g.id !== gameId || g.type !== 'wolf') return g;
    const picks = (g.wolfPicks ?? []).filter(p => p.holeNumber !== pick.holeNumber);
    const clean: WolfPick = {
      holeNumber: pick.holeNumber,
      wolfId: pick.wolfId,
      partnerId: pick.partnerId,
      isBlindWolf: pick.partnerId === null && pick.isBlindWolf,
    };
    return { ...g, wolfPicks: [...picks, clean].sort((a, b) => a.holeNumber - b.holeNumber) };
  });
}

// Check if Wolf decision is pending (all players have teed off but no decision recorded)
export function isWolfDecisionPending(
  holeNumber: number,
  results: WolfHoleResult[],
  hasScores: boolean
): boolean {
  const hasResult = results.some(r => r.holeNumber === holeNumber);
  return hasScores && !hasResult;
}

// Get settlements for Wolf game
export function calculateWolfSettlements(
  results: WolfHoleResult[],
  players: Player[],
  stakes: number
): { fromPlayerId: string; toPlayerId: string; amount: number }[] {
  const standings = calculateWolfStandings(results, players, stakes);
  const settlements: { fromPlayerId: string; toPlayerId: string; amount: number }[] = [];
  
  // Simple net settlement - everyone settles with everyone
  const netAmounts = new Map<string, number>();
  standings.forEach(s => netAmounts.set(s.playerId, s.earnings));
  
  // Pair up winners with losers
  const winners = standings.filter(s => s.earnings > 0).sort((a, b) => b.earnings - a.earnings);
  const losers = standings.filter(s => s.earnings < 0).sort((a, b) => a.earnings - b.earnings);
  
  // Track remaining budget for each winner to prevent overpayment
  const winnerBudget = new Map<string, number>();
  winners.forEach(w => winnerBudget.set(w.playerId, w.earnings));

  losers.forEach(loser => {
    let remaining = Math.abs(loser.earnings);
    winners.forEach(winner => {
      const budget = winnerBudget.get(winner.playerId) ?? 0;
      if (remaining > 0 && budget > 0) {
        const payment = Math.min(remaining, budget);
        if (payment > 0.01) {
          settlements.push({
            fromPlayerId: loser.playerId,
            toPlayerId: winner.playerId,
            amount: Math.round(payment * 100) / 100,
          });
          remaining -= payment;
          winnerBudget.set(winner.playerId, budget - payment);
        }
      }
    });
  });
  
  return settlements;
}
