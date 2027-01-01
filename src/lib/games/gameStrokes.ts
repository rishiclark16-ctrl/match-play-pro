/**
 * Handicap strokes for one game.
 *
 * A round can hold games that give strokes differently: in a match you play off the low
 * man, in skins everyone gets their full course handicap. So strokes belong to the game,
 * not to the player. `PlayerWithScores.strokesPerHole` is the player's own full strokes.
 */
import type { GameConfig, HoleInfo, PlayerWithScores, Round } from '@/types/golf';
import { getStrokesPerHole } from '@/lib/handicapUtils';
import { gameIsNet } from './net';
import { strokesFrom, usesCurrentRules } from './rules';
import type { StrokesPerHoleMap } from './skins';

type Handicapped = Pick<PlayerWithScores, 'id' | 'playingHandicap' | 'exactHandicap' | 'strokesPerHole'>;

/** Strokes each player gets from a percentage of their own unrounded course handicap. */
export function fullStrokes(players: Handicapped[], holeInfo: HoleInfo[], pct = 100, cap: number | null = null): StrokesPerHoleMap {
  return new Map(players.map(p => {
    const exact = p.exactHandicap ?? p.playingHandicap ?? 0;
    const capped = cap === null ? exact : Math.min(exact, cap);
    return [p.id, getStrokesPerHole(Math.round((capped * pct) / 100) || 0, holeInfo)];
  }));
}

/** Strokes off the lowest player in `players`: a percentage of the difference. */
export function lowManStrokes(players: Handicapped[], holeInfo: HoleInfo[], pct = 100, cap: number | null = null): StrokesPerHoleMap {
  const hcp = (p: Handicapped) => {
    const h = p.playingHandicap ?? 0;
    return cap === null ? h : Math.min(h, cap);
  };
  const low = Math.min(...players.map(hcp));
  return new Map(players.map(p => [p.id, getStrokesPerHole(Math.round(((hcp(p) - low) * pct) / 100) || 0, holeInfo)]));
}

/** The strokes `game` is played with, or undefined when it's played gross. */
export function strokesForGame(
  game: GameConfig | null | undefined, players: Handicapped[], holeInfo: HoleInfo[],
): StrokesPerHoleMap | undefined {
  if (!game || !gameIsNet(game) || !players.length) return undefined;
  if (!usesCurrentRules(game)) {
    // Before 3.10 every game used the same strokes.
    const map: StrokesPerHoleMap = new Map();
    for (const p of players) if (p.strokesPerHole) map.set(p.id, p.strokesPerHole);
    return map.size ? map : undefined;
  }
  return strokesFrom(game) === 'low'
    ? lowManStrokes(players, holeInfo, game.handicapPct)
    : fullStrokes(players, holeInfo, game.handicapPct);
}

/**
 * Players with the strokes to show on the hole being played. When the round has one match
 * everybody is in, that's the match's strokes, because that's what decides the hole;
 * otherwise each player's own. Net totals stay the player's own either way.
 */
export function withHoleStrokes(round: Pick<Round, 'games' | 'holeInfo'>, players: PlayerWithScores[]): PlayerWithScores[] {
  const g = matchOnEveryHole(round, players.length);
  const strokes = g && usesCurrentRules(g) ? strokesForGame(g, players, round.holeInfo) : undefined;
  return strokes ? players.map(p => ({ ...p, strokesPerHole: strokes.get(p.id) })) : players;
}

/** The match everybody plays: a team match, or a match or Nassau between two. */
export function matchOnEveryHole(round: Pick<Round, 'games'>, playerCount: number): GameConfig | undefined {
  const find = (type: GameConfig['type']) => round.games?.find(g => g.type === type);
  const match = find('match');
  if (match && (playerCount === 2 || match.matchPlayFormat === 'fourball')) return match;
  return playerCount === 2 ? find('nassau') : find('sixes');
}
