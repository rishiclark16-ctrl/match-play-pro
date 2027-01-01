import type { Player, Round, Score } from '@/types/golf';
import { calculatePlayingHandicap, getStrokesPerHole } from '@/lib/handicapUtils';
import type { TournamentCard } from './types';
import { adjustHandicap } from './handicap';

export interface HandicapRule { pct: number; cap: number | null }
const FULL: HandicapRule = { pct: 1, cap: null };

/**
 * Same entrant across days and groups: the profile when they have the app,
 * otherwise their name (lower-cased, spaces squeezed).
 */
export function entrantKey(p: Pick<Player, 'profileId' | 'name'>): string {
  return p.profileId ? `u:${p.profileId}` : `n:${p.name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Handicap strokes per hole for a tournament: each player's full playing
 * handicap off the round's (or their own tee's) slope and rating. Unlike a
 * two-player match, nobody plays off anyone else, so there are no differentials.
 */
export function playingHandicapFor(round: Round, player: Player, rule: HandicapRule = FULL): number {
  const holes = round.holeInfo;
  const totalPar = holes.reduce((s, h) => s + h.par, 0);
  const tee = round.mixedTees ? round.teeSets?.find(t => t.id === player.teeSetId) : undefined;
  const playing = round.handicapMode === 'manual'
    ? (player.manualStrokes ?? 0)
    : player.handicap === undefined
      ? 0
      : calculatePlayingHandicap(player.handicap, tee?.slope ?? round.slope ?? 113, round.holes, tee?.courseRating ?? round.rating, tee?.par ?? totalPar);
  return round.handicapMode === 'manual' ? playing : adjustHandicap(playing, rule.pct, rule.cap);
}

export function tournamentStrokes(round: Round, player: Player, rule: HandicapRule = FULL): number[] {
  const map = getStrokesPerHole(playingHandicapFor(round, player, rule), round.holeInfo);
  return round.holeInfo.map(h => map.get(h.number) ?? 0);
}

/** One card per (non-ghost) player per round. */
export function cardsFromRounds(rounds: Round[], players: Player[], scores: Score[], rule: HandicapRule = FULL): TournamentCard[] {
  const byPlayer = new Map<string, Map<number, number>>();
  for (const s of scores) {
    const m = byPlayer.get(s.playerId) ?? new Map<number, number>();
    m.set(s.holeNumber, s.strokes);
    byPlayer.set(s.playerId, m);
  }
  const roundById = new Map(rounds.map(r => [r.id, r]));
  const cards: TournamentCard[] = [];
  for (const p of players) {
    const round = roundById.get(p.roundId);
    if (!round || p.isGhost) continue;
    const m = byPlayer.get(p.id);
    cards.push({
      entrantKey: entrantKey(p),
      name: p.name,
      roundId: round.id,
      pars: round.holeInfo.map(h => h.par),
      gross: round.holeInfo.map(h => m?.get(h.number) ?? null),
      strokes: tournamentStrokes(round, p, rule),
      si: round.holeInfo.map(h => h.handicap ?? h.number),
      handicap: p.handicap,
      seat: p.orderIndex,
      day: dayOf(round.createdAt),
    });
  }
  return cards;
}

function dayOf(d: Date | string | undefined): string {
  const t = d instanceof Date ? d : d ? new Date(d) : null;
  return t && !isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : '';
}
