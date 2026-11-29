import { Player, WolfHoleResult } from '@/types/golf';
import { SkinsResult } from './skins';
import { NassauResult } from './nassau';
import { VegasResult } from './vegas';
import { NinesResult } from './nines';
import { DefenderResult } from './defender';
import { SixesResult } from './sixes';
import { HouseGameResult } from './houseGame';
import { PropBet } from '@/types/betting';
import {
  houseGamePayments, nassauPayments, netPayments, propBetPayments, singlesMatchPayments, skinsPayments,
  standingsPayments, vegasPayments, wolfPayments, type NetSettlement, type Payment,
} from './moneyLedger';

export type { NetSettlement } from './moneyLedger';

/**
 * Nets game results into who-pays-whom. A thin wrapper over the shared ledger
 * (moneyLedger.ts); the app's screens get their money from computeRoundMoney
 * (roundMoney.ts), which uses the same conversions.
 */
export function calculateSettlement(
  players: Player[],
  skinsResult?: SkinsResult,
  nassauResult?: NassauResult,
  matchPlayWinnerId?: string | null,
  matchPlayStakes?: number,
  wolfResults?: WolfHoleResult[],
  wolfStakes?: number,
  propBets?: PropBet[],
  houseGameResult?: HouseGameResult,
  vegasResult?: VegasResult,
  ninesResult?: NinesResult,
  defenderResult?: DefenderResult,
  sixesResult?: SixesResult,
  /** Fourball (2v2) match and custom-game payments, already as transfers. */
  fourballPayments?: Payment[],
): NetSettlement[] {
  const fromStandings = (r?: { standings: { playerId: string; earnings: number }[] }) =>
    r ? standingsPayments(r.standings.map(s => ({ playerId: s.playerId, amount: s.earnings }))) : [];
  return netPayments(players, [
    ...skinsPayments(skinsResult),
    ...nassauPayments(nassauResult),
    ...(fourballPayments ?? []),
    ...singlesMatchPayments(players, matchPlayWinnerId, matchPlayStakes),
    ...wolfPayments(players, wolfResults, wolfStakes),
    ...propBetPayments(players, propBets),
    ...houseGamePayments(houseGameResult),
    ...vegasPayments(players, vegasResult),
    ...fromStandings(ninesResult),
    ...fromStandings(defenderResult),
    ...fromStandings(sixesResult),
  ]);
}

export function formatSettlementText(settlement: NetSettlement): string {
  return `${settlement.fromPlayerName} owes ${settlement.toPlayerName} $${settlement.amount.toFixed(2)}`;
}

export function getTotalWinnings(
  playerId: string,
  settlements: NetSettlement[]
): number {
  let total = 0;
  
  settlements.forEach(s => {
    if (s.toPlayerId === playerId) {
      total += s.amount;
    } else if (s.fromPlayerId === playerId) {
      total -= s.amount;
    }
  });
  
  return total;
}
