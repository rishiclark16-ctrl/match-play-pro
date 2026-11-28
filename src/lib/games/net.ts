import type { GameConfig } from '@/types/golf';

/**
 * The one rule for whether a game is played with handicap strokes: the game's own
 * `useNet` flag. Rounds set up by voice or by hand store it on every game; rounds
 * from before that (no flag) were shown gross during play, so they settle gross too.
 */
export function gameIsNet(game: Pick<GameConfig, 'useNet'> | null | undefined): boolean {
  return game?.useNet === true;
}
