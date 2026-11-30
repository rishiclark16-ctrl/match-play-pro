/**
 * Switches for games that can be hidden from setup.
 *
 * Wolf: pays from the pick the scorekeeper records on each hole (`GameConfig.wolfPicks`,
 * recorded with `WolfPickBar` on the scorecard; hole results are derived by
 * `resolveWolfResults`). Offered in manual setup and by the voice builder. Setting this
 * to false hides it in manual setup only; the voice builder (roundPlan/games.ts) would
 * need its own note again.
 */
export const WOLF_AVAILABLE = true;
