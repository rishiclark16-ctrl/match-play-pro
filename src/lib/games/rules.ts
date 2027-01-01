/**
 * Which scoring rules a game is played under (docs/scoring-rules.md).
 *
 * Every game on a new round is stamped with `rules: CURRENT_RULES`. Money is worked out
 * from the card each time it's shown, so without the stamp a change to a rule would
 * change what people already settled. A game with no stamp keeps the rules it was
 * played with: never "fix" one of those branches, and bump the number for a new rule.
 */
import type { GameConfig, Round } from '@/types/golf';

export const CURRENT_RULES = 2;

type RuledGame = Pick<GameConfig, 'rules'>;

/** True when the game uses the 3.10 rules. */
export const usesCurrentRules = (game: RuledGame | null | undefined): boolean => (game?.rules ?? 1) >= 2;

/** A round with no games has nowhere to keep the stamp, so it goes by when it was created. */
const RULES_2_FROM = Date.UTC(2027, 0, 15);

/** True when the round was created under the 3.10 rules. */
export function roundUsesCurrentRules(round: Pick<Round, 'games' | 'createdAt'> | null | undefined): boolean {
  if (!round) return false;
  if (round.games?.length) return round.games.some(usesCurrentRules);
  return !!round.createdAt && new Date(round.createdAt).getTime() >= RULES_2_FROM;
}

/** Stamps the games of a round that is being created. */
export const stampRules = (games: GameConfig[]): GameConfig[] => games.map(g => ({ ...g, rules: g.rules ?? CURRENT_RULES }));

/** Matches (one on one, or team against team) play off the low man; the rest on full strokes (rules 2, 4, 5). */
export function strokesFrom(game: Pick<GameConfig, 'type' | 'strokesFrom' | 'spec'>): 'low' | 'full' {
  if (game.strokesFrom) return game.strokesFrom;
  if (game.type === 'match' || game.type === 'sixes' || game.type === 'nassau') return 'low';
  // A custom game where fixed or rotating teams play for holes is a team match too.
  const spec = game.type === 'custom' ? game.spec : undefined;
  const teams = spec?.sides.kind === 'teams' || spec?.sides.kind === 'rotating_teams';
  const holes = !!spec?.contests.every(c => c.kind === 'low_wins' && c.metric !== 'vegas' && c.metric !== 'daytona');
  return teams && holes ? 'low' : 'full';
}
