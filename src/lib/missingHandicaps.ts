import { gameIsNet } from '@/lib/games/net';
import type { GameConfig } from '@/types/golf';

/**
 * Players with no handicap in a round where strokes matter: a game is scored net and
 * somebody else has one. Left alone they'd quietly play off scratch (rule 7). When nobody
 * has a handicap there are no strokes to get wrong, so nobody is asked.
 */
export function missingHandicaps<P extends { handicap?: number | null }>(players: P[], games: GameConfig[]): P[] {
  if (!games.some(gameIsNet)) return [];
  const missing = players.filter(p => p.handicap == null);
  return missing.length < players.length ? missing : [];
}

/** "Tim has" / "Tim and Sam have". */
export function namesHave(names: string[]): string {
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list} ${names.length > 1 ? 'have' : 'has'}`;
}
