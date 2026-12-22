/**
 * Presses: Nassau auto-press and the house-game birdie press. Pure ports of
 * web `useNassauAutoPress` / `useBirdiePress` (keep in step); the hook only
 * decides when to run them and writes the result.
 */
import { checkAutoPress, createPress } from '@/lib/games/nassau';
import type { Press, PlayerWithScores, GameConfig, Score } from '@/types/golf';

interface RoundLike { id: string; holes: number; games?: GameConfig[]; presses?: Press[] }

function strokesMap(players: PlayerWithScores[]): Map<string, Map<number, number>> | undefined {
  const m = new Map<string, Map<number, number>>();
  for (const p of players) if (p.strokesPerHole) m.set(p.id, p.strokesPerHole);
  return m.size ? m : undefined;
}

/** A new auto-press, or null. 2-player Nassau with autoPress only. */
export function findNassauAutoPress(round: RoundLike, scores: Score[], players: PlayerWithScores[], presses: Press[]): { press: Press; stakes: number; pressingName: string } | null {
  const g = round.games?.find(x => x.type === 'nassau');
  if (!g || !g.autoPress || players.length !== 2) return null;
  const press = checkAutoPress(scores, players, g.stakes, presses, round.holes as 9 | 18, g.useNet ? strokesMap(players) : undefined);
  if (!press) return null;
  const name = (players.find(p => p.id === press.initiatedBy)?.name || 'Player').split(' ')[0];
  return { press, stakes: g.stakes, pressingName: name };
}

/** Birdie presses from the current hole (house game with pressRules.trigger === 'birdie'). Max 3 presses. */
export function findBirdiePresses(round: RoundLike, trigger: string | null | undefined, hole: number, par: number, players: PlayerWithScores[], presses: Press[]): Press[] {
  if (trigger !== 'birdie') return [];
  const house = round.games?.find(g => g.type === 'house');
  if (!house) return [];
  const stakes = house.stakes || 1;
  const out: Press[] = [];
  for (const p of players) {
    if (presses.length + out.length >= 3) break;
    const s = p.scores.find(x => x.holeNumber === hole);
    if (!s) continue;
    if (s.strokes - (p.strokesPerHole?.get(hole) ?? 0) - par !== -1) continue;
    const next = hole + 1;
    if (next > round.holes) continue;
    if ([...presses, ...out].some(x => x.startHole === next && x.initiatedBy === p.id)) continue;
    out.push(createPress(p.id, next, stakes));
  }
  return out;
}

/** The `presses` row web inserts (useSupabaseRound.addPress). Keep in step. */
export function pressRow(roundId: string, p: Press) {
  return { round_id: roundId, initiated_by: p.initiatedBy || null, start_hole: p.startHole, stakes: p.stakes, status: p.status };
}

/** Same press already stored (unique round + start hole + player). */
export function samePress(a: Press, b: Press): boolean {
  return a.startHole === b.startHole && (a.initiatedBy ?? null) === (b.initiatedBy ?? null);
}
