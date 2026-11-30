/**
 * Switches for games that can be hidden from setup.
 *
 * Wolf: pays from the pick the scorekeeper records on each hole (`GameConfig.wolfPicks`,
 * recorded with `WolfPickBar` on the scorecard; hole results are derived by
 * `resolveWolfResults`). Offered in manual setup and by the voice builder. Set to false
 * to hide it again (manual setup hides it, the voice builder leaves it out with a note).
 */
export const WOLF_AVAILABLE = true;
