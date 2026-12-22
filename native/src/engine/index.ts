/**
 * The money engine, imported from the web app unchanged. Every native screen gets
 * money from computeRoundMoney, exactly as the web screens and the watch do.
 */
export { computeRoundMoney, lastHoleOf, MONEY_GAMES } from '@/lib/games/roundMoney';
export type { RoundMoney, RoundMoneyInput, MoneyBreakdown } from '@/lib/games/roundMoney';
export { formatMoney } from '@/lib/formatMoney';
export { resumeHole, lastScoredHole, liveMoneyThroughHole } from '@/lib/scorecardProgress';
export { withWolfResults } from '@/lib/games/wolfRound';
export { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
export {
  transformRound, transformPlayer, transformScore, transformPress,
} from '@/lib/transformers';
export type { DbRound, DbPlayer, DbScore, DbPress } from '@/lib/transformers';
export type { Round, Player, Score, Press, HoleInfo, GameConfig, PlayerWithScores } from '@/types/golf';
export type { PropBet } from '@/types/betting';
