/**
 * Who won the round (docs/scoring-rules.md, rule 9): the main game decides, not the
 * lowest score. The main game is the match, else the Nassau, else the first game set up.
 */
import type { Round } from '@/types/golf';
import type { MoneyGame, RoundMoney } from './roundMoney';
import { roundUsesCurrentRules } from './rules';

const MONEY_KEY: Partial<Record<string, MoneyGame>> = {
  match: 'match', nassau: 'nassau', skins: 'skins', wolf: 'wolf', vegas: 'vegas', nines: 'nines',
  defender: 'defender', sixes: 'sixes', house: 'houseGame', custom: 'custom',
};

export interface MainGameResult {
  /** Everyone who finished top of the main game. Empty = it ended level. */
  winnerIds: string[];
}

/** Null when the scores decide: no game for money, or a round from before 3.10. */
export function mainGameResult(round: Round, money: RoundMoney): MainGameResult | null {
  if (!roundUsesCurrentRules(round)) return null;
  const games = (round.games ?? []).filter(g => MONEY_KEY[g.type]);
  const main = games.find(g => g.type === 'match') ?? games.find(g => g.type === 'nassau') ?? games[0];
  if (!main) return null;
  const match = money.results.matchResult;
  if (main.type === 'match' && match) {
    const team = match.teams?.find(t => t.id === match.winnerId);
    return { winnerIds: team?.playerIds ?? (match.winnerId ? [match.winnerId] : []) };
  }
  if (!(main.stakes > 0)) return null;
  const won = [...money.breakdown].map(([id, b]) => ({ id, amount: b[MONEY_KEY[main.type]!] }));
  const top = Math.max(0, ...won.map(w => w.amount));
  return { winnerIds: top > 0 ? won.filter(w => w.amount === top).map(w => w.id) : [] };
}
