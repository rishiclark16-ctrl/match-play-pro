/**
 * The money ledger every money screen shares: each game's result turned into
 * payments (who pays whom how much), and the payments netted per pair of players.
 *
 * `computeRoundMoney` (roundMoney.ts) builds a round's payments with these helpers;
 * `calculateSettlement` (settlement.ts) is a thin wrapper over the same helpers.
 * Keep the conversions here, in one place, so the live tracker, the in-round
 * preview, settle-up and the round dashboard can't drift apart again.
 */
import type { Player, Settlement, WolfHoleResult } from '@/types/golf';
import { isPenaltyPropBet, type PropBet } from '@/types/betting';
import { calculateWolfStandings } from './wolf';
import type { SkinsResult } from './skins';
import type { NassauResult } from './nassau';
import type { VegasResult } from './vegas';
import type { HouseGameResult } from './houseGame';

export interface Payment {
  from: string;
  to: string;
  amount: number;
}

export interface NetSettlement {
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  amount: number;
}

type Named = Pick<Player, 'id' | 'name'>;

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Turns zero-sum standings (positive = won) into payments: each loser pays every
 * winner in proportion to what that winner is up. Shares are rounded to the cent
 * and the last winner takes the remainder, so each loser pays exactly their loss.
 * If the standings don't sum to zero, winners get only what the losers pay.
 */
export function standingsPayments(standings: { playerId: string; amount: number }[]): Payment[] {
  const winners = standings.filter(s => s.amount > 0);
  const losers = standings.filter(s => s.amount < 0);
  const totalWon = winners.reduce((sum, w) => sum + w.amount, 0);
  if (totalWon <= 0) return [];
  const out: Payment[] = [];
  for (const loser of losers) {
    const loss = cents(-loser.amount);
    let left = loss;
    winners.forEach((winner, i) => {
      if (left <= 0) return;
      const share = i === winners.length - 1 ? cents(left) : Math.min(left, cents((winner.amount / totalWon) * loss));
      if (share > 0) out.push({ from: loser.playerId, to: winner.playerId, amount: share });
      left = cents(left - share);
    });
  }
  return out;
}

export function skinsPayments(result: SkinsResult | undefined): Payment[] {
  if (!result) return [];
  return standingsPayments(result.standings.map(s => ({ playerId: s.playerId, amount: s.earnings })));
}

export function nassauPayments(result: NassauResult | undefined): Payment[] {
  return (result?.settlements ?? []).map((s: Settlement) => ({ from: s.fromPlayerId, to: s.toPlayerId, amount: s.amount }));
}

/** Singles match: a flat stake on the match, paid by the other player to the winner. */
export function singlesMatchPayments(players: Named[], winnerId: string | null | undefined, stakes: number | undefined): Payment[] {
  if (!winnerId || !(stakes && stakes > 0) || players.length !== 2) return [];
  const loser = players.find(p => p.id !== winnerId);
  return loser ? [{ from: loser.id, to: winnerId, amount: stakes }] : [];
}

export function wolfPayments(players: Player[], wolfResults: WolfHoleResult[] | undefined, stakes: number | undefined): Payment[] {
  if (!wolfResults?.length || !(stakes && stakes > 0)) return [];
  const standings = calculateWolfStandings(wolfResults, players, stakes);
  return standingsPayments(standings.map(s => ({ playerId: s.playerId, amount: s.earnings })));
}

/**
 * Vegas: seats 1+2 against seats 3+4. `teamXEarnings` is dollars per player, so
 * each losing player pays each winner half of it (each player wins/loses the full amount).
 */
export function vegasPayments(players: Named[], result: VegasResult | undefined): Payment[] {
  if (!result || players.length !== 4) return [];
  const teamA = [players[0], players[1]];
  const teamB = [players[2], players[3]];
  const [winners, losers, perPlayer] =
    result.teamAEarnings > 0 ? [teamA, teamB, result.teamAEarnings]
    : result.teamBEarnings > 0 ? [teamB, teamA, result.teamBEarnings]
    : [[], [], 0];
  const each = cents(perPlayer / 2);
  return losers.flatMap(l => winners.map(w => ({ from: l.id, to: w.id, amount: each })));
}

export function houseGamePayments(result: HouseGameResult | undefined): Payment[] {
  if (!result) return [];
  return standingsPayments(result.standings.map(s => ({ playerId: s.playerId, amount: s.netEarnings })));
}

/**
 * The side bets that pay. A snake is held, not won: each three-putt passes it on and the
 * last holder pays once (rule 15). `lastSnakeOnly` false is rounds from before 3.10,
 * where every recorded snake paid.
 */
export function payingPropBets(propBets: PropBet[], lastSnakeOnly: boolean): PropBet[] {
  if (!lastSnakeOnly) return propBets;
  const held = propBets.filter(b => b.type === 'snake' && b.winnerId);
  const last = held.reduce<PropBet | undefined>((a, b) =>
    !a || b.holeNumber > a.holeNumber || (b.holeNumber === a.holeNumber && +new Date(b.createdAt) >= +new Date(a.createdAt)) ? b : a, undefined);
  return propBets.filter(b => b.type !== 'snake' || b === last || !b.winnerId);
}

/**
 * Prop bets with a recorded player: everyone else pays the winner the stake. A penalty
 * bet (snake) is the other way round: the recorded player pays everyone (Notion 09.2 M9).
 */
export function propBetPayments(players: Named[], propBets: PropBet[] | undefined): Payment[] {
  const out: Payment[] = [];
  for (const bet of propBets ?? []) {
    const recorded = bet.winnerId;
    if (!recorded || !(bet.stakes > 0) || !players.some(p => p.id === recorded)) continue;
    const penalty = isPenaltyPropBet(bet.type);
    for (const p of players) {
      if (p.id === recorded) continue;
      out.push(penalty ? { from: recorded, to: p.id, amount: bet.stakes } : { from: p.id, to: recorded, amount: bet.stakes });
    }
  }
  return out;
}

/**
 * Nets payments per pair of players (A owes B $10, B owes A $4 → A owes B $6),
 * largest first. Payments that name someone outside `players` are ignored.
 */
export function netPayments(players: Named[], payments: Payment[]): NetSettlement[] {
  const byId = new Map(players.map(p => [p.id, p]));
  const owed = new Map<string, number>();
  for (const p of payments) {
    if (p.from === p.to || !byId.has(p.from) || !byId.has(p.to) || !(p.amount > 0)) continue;
    const k = `${p.from}|${p.to}`;
    owed.set(k, (owed.get(k) ?? 0) + p.amount);
  }
  const out: NetSettlement[] = [];
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const net = cents((owed.get(`${a.id}|${b.id}`) ?? 0) - (owed.get(`${b.id}|${a.id}`) ?? 0));
      if (Math.abs(net) < 0.005) continue;
      const [from, to] = net > 0 ? [a, b] : [b, a];
      out.push({ fromPlayerId: from.id, fromPlayerName: from.name, toPlayerId: to.id, toPlayerName: to.name, amount: Math.abs(net) });
    }
  }
  return out.sort((x, y) => y.amount - x.amount);
}

export interface GhostSplit {
  /** What real players owe a ghost: the ghost pot (settled outside the round's money). */
  potEntries: NetSettlement[];
  potAmount: number;
  /** Settlements between real players only. What a ghost "owes" is dropped: nobody pays it. */
  realSettlements: NetSettlement[];
}

/**
 * Splits settlements into the ghost pot and real players' money. A ghost (an absent
 * member scored at net par) isn't a person, so money owed to one goes into a pot and
 * money a ghost "owes" isn't paid by anyone. The results screen and the group tab
 * both use this, so they always agree.
 */
export function splitGhostMoney(settlements: NetSettlement[], ghostIds: ReadonlySet<string>): GhostSplit {
  const potEntries = settlements.filter(s => ghostIds.has(s.toPlayerId) && !ghostIds.has(s.fromPlayerId));
  return {
    potEntries,
    potAmount: cents(potEntries.reduce((sum, s) => sum + s.amount, 0)),
    realSettlements: settlements.filter(s => !ghostIds.has(s.fromPlayerId) && !ghostIds.has(s.toPlayerId)),
  };
}
