/**
 * One money calculation for the whole app.
 *
 * The live money tracker, the in-round settle-up preview, the results screen and
 * the finished-round dashboard all call `computeRoundMoney`, so a round shows the
 * same money everywhere. (They used to compute it four different ways and drift:
 * settle-up said +$28 while the tracker said +$22 for the same round.)
 *
 * Rules, all established elsewhere and applied here once:
 * - Players and their per-hole handicap strokes come from `buildPlayersWithScores`
 *   (shared with the live scorecard), incl. differential strokes in a 2-player match.
 * - A game is net when `gameIsNet(game)` (`game.useNet === true`). Custom games use
 *   their own spec's `net` flag. Each game's strokes come from `strokesForGame`.
 * - The rules a game is played under are on the game (`rules.ts`): one set up before
 *   3.10 keeps its old rules, so a finished round shows what people settled.
 * - Match play is a flat stake on the match; fourball uses the team options and
 *   `fourballMoney`; custom games settle through the custom engine; skins refund
 *   unresolved carryovers; a snake is a penalty prop bet.
 * - `throughHole` is the live view ("if the round ended here"): only holes up to it
 *   count, and an unfinished match or bet credits whoever leads it now. Without it,
 *   or with it on the last hole, the round is settled as final. So the tracker on the
 *   last hole and settle-up agree by construction.
 */
import type { GameConfig, Player, PlayerWithScores, Press, Round, Score } from '@/types/golf';
import type { PropBet } from '@/types/betting';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
import { buildScoringConfig } from '@/lib/houseGame/engine';
import { logger } from '@/lib/logger';
import { strokesForGame } from './gameStrokes';
import { settleNassau, settleSinglesMatch, nassauResultOf, type MatchPair, type NassauPair } from './pairs';
import { roundUsesCurrentRules, usesCurrentRules } from './rules';
import { calculateSkins, type SkinsResult } from './skins';
import { calculateNassau, type NassauResult } from './nassau';
import {
  calculateFourballMatchPlay, calculateMatchPlay, fourballMoney, fourballOptions, type MatchPlayResult,
} from './matchPlay';
import { calculateWolfStandings, type WolfStanding } from './wolf';
import { calculateVegas, type VegasResult } from './vegas';
import { calculateNines, type NinesResult } from './nines';
import { calculateDefender, type DefenderResult } from './defender';
import { calculateSixes, type SixesResult } from './sixes';
import { calculateHouseGame, type HouseGameResult } from './houseGame';
import { settleCustomGame } from './custom/engine';
import {
  houseGamePayments, nassauPayments, netPayments, payingPropBets, propBetPayments, singlesMatchPayments, skinsPayments,
  standingsPayments, vegasPayments, wolfPayments, type NetSettlement, type Payment,
} from './moneyLedger';

export const MONEY_GAMES = [
  'skins', 'nassau', 'match', 'wolf', 'vegas', 'nines', 'defender', 'sixes', 'houseGame', 'custom', 'propBets',
] as const;
export type MoneyGame = typeof MONEY_GAMES[number];
export type MoneyBreakdown = Record<MoneyGame, number> & { total: number };

export interface GamePayment extends Payment {
  game: MoneyGame;
}

/** Each game's own result, for the screens that show games (first game of each type). */
export interface GameResults {
  skinsResult?: SkinsResult;
  nassauResult?: NassauResult;
  wolfStandings?: WolfStanding[];
  vegasResult?: VegasResult;
  ninesResult?: NinesResult;
  defenderResult?: DefenderResult;
  sixesResult?: SixesResult;
  houseGameResult?: HouseGameResult;
  matchResult?: MatchPlayResult;
  /** Nassau under the 3.10 rules: every pair's bets and presses. */
  nassauPairs?: NassauPair[];
  /** A singles match with three or more: every pair's match. */
  matchPairs?: MatchPair[];
}

export interface RoundMoneyInput {
  round: Round;
  /** The round's players in seat order (Vegas pairs seats 1+2 against 3+4). */
  players: Player[];
  scores: Score[];
  /** Nassau presses. Defaults to `round.presses`. */
  presses?: Press[];
  propBets?: PropBet[];
  /** Live view through this hole. Omitted = the final settlement. */
  throughHole?: number;
  /** Show who is ahead even once the last hole is reached (the cards during a round). */
  live?: boolean;
}

export interface RoundMoney {
  /** True when settled as final (no `throughHole`, or it is the last hole). */
  final: boolean;
  throughHole: number;
  /** Players with scores and handicap strokes (from buildPlayersWithScores). */
  players: PlayerWithScores[];
  results: GameResults;
  /** Every payment, tagged with the game it comes from. */
  payments: GamePayment[];
  breakdown: Map<string, MoneyBreakdown>;
  /** Net per player, in dollars (positive = up). Sums to zero. */
  totals: Map<string, number>;
  /** Who pays whom, netted per pair, largest first. */
  settlements: NetSettlement[];
}

const cents = (n: number) => Math.round(n * 100) / 100;

const emptyBreakdown = (): MoneyBreakdown => ({
  skins: 0, nassau: 0, match: 0, wolf: 0, vegas: 0, nines: 0, defender: 0, sixes: 0,
  houseGame: 0, custom: 0, propBets: 0, total: 0,
});

const fromStandings = (r?: { standings: { playerId: string; earnings: number }[] }) =>
  r ? standingsPayments(r.standings.map(s => ({ playerId: s.playerId, amount: s.earnings }))) : [];

/** Highest hole number in the round. */
export function lastHoleOf(round: Pick<Round, 'holeInfo' | 'holes'>): number {
  const nums = (round.holeInfo ?? []).map(h => h.number);
  return nums.length ? Math.max(...nums) : round.holes || 18;
}

/**
 * Very old rounds stored singles match play as the `matchPlay` flag and the
 * round's stake, with no match game. Those still settle (gross: no net flag).
 */
function gamesOf(round: Round, playerCount: number): GameConfig[] {
  const games = round.games ?? [];
  if (round.matchPlay && playerCount === 2 && (round.stakes ?? 0) > 0 && !games.some(g => g.type === 'match')) {
    return [...games, { id: 'legacy-match', type: 'match', stakes: round.stakes ?? 0 }];
  }
  return games;
}

export function computeRoundMoney(input: RoundMoneyInput): RoundMoney {
  const { round } = input;
  const holeInfo = round.holeInfo ?? [];
  const lastHole = lastHoleOf(round);
  const throughHole = Math.min(input.throughHole ?? lastHole, lastHole);
  const final = throughHole >= lastHole && !input.live;
  const holesInRound: 9 | 18 = (holeInfo.length > 0 && holeInfo.length <= 9) || round.holes === 9 ? 9 : 18;

  const players = buildPlayersWithScores(round, input.players, input.scores);
  const scores = input.scores.filter(s => s.holeNumber <= throughHole);
  const presses = (input.presses ?? round.presses ?? []).filter(p => p.startHole <= throughHole);
  const propBets = payingPropBets((input.propBets ?? []).filter(b => b.holeNumber <= throughHole), roundUsesCurrentRules(round));
  const netFor = (g: GameConfig) => strokesForGame(g, players, holeInfo);
  const names = new Map(players.map(p => [p.id, p.name]));

  const results: GameResults = {};
  const payments: GamePayment[] = [];
  const add = (game: MoneyGame, list: Payment[]) => { for (const p of list) payments.push({ ...p, game }); };
  const n = players.length;

  for (const g of gamesOf(round, n)) {
    const stakes = g.stakes ?? 0;
    switch (g.type) {
      case 'skins': {
        const r = calculateSkins(scores, players, lastHole, stakes, g.carryover !== false, netFor(g));
        results.skinsResult ??= r;
        add('skins', skinsPayments(r));
        break;
      }
      case 'nassau': {
        if (usesCurrentRules(g)) {
          const { pairs, payments: list } = settleNassau({ game: g, players, scores, holeInfo, final, presses });
          if (!results.nassauPairs) {
            results.nassauPairs = pairs;
            if (pairs.length === 1) results.nassauResult = nassauResultOf(pairs[0], list, names);
          }
          add('nassau', list);
          break;
        }
        // The Nassau calculator settles two players; 3+ is played as a custom game.
        const r = calculateNassau(scores, players, stakes, presses, holesInRound, netFor(g));
        results.nassauResult ??= r;
        if (n === 2) add('nassau', nassauPayments(r));
        break;
      }
      case 'match': {
        if (g.matchPlayFormat === 'fourball' && g.matchPlayTeams?.length === 2) {
          const r = calculateFourballMatchPlay(scores, players, holeInfo, netFor(g), holesInRound, g.matchPlayTeams, fourballOptions(g));
          results.matchResult ??= r;
          add('match', fourballMoney(g, r, final));
        } else if (usesCurrentRules(g) && n >= 2) {
          const { pairs, payments: list } = settleSinglesMatch({ game: g, players, scores, holeInfo, final, holes: holesInRound });
          if (pairs.length === 1) results.matchResult ??= pairs[0].result;
          else results.matchPairs ??= pairs;
          add('match', list);
        } else if (n === 2) {
          const r = calculateMatchPlay(scores, players, holeInfo, netFor(g), holesInRound);
          results.matchResult ??= r;
          // Live: whoever leads now, "if the match ended here". Final: only a decided match pays.
          const winner = final ? r.winnerId : r.winnerId ?? (r.holesUp > 0 ? r.leaderId : null);
          add('match', singlesMatchPayments(players, winner, stakes));
        }
        break;
      }
      case 'wolf': {
        if (n >= 3 && g.wolfResults) {
          const picks = g.wolfResults.filter(r => r.holeNumber <= throughHole);
          results.wolfStandings ??= calculateWolfStandings(picks, players, stakes);
          add('wolf', wolfPayments(players, picks, stakes));
        }
        break;
      }
      case 'vegas': {
        if (n === 4) {
          const r = calculateVegas(scores, players, holeInfo, stakes, holeInfo.length, netFor(g), g.carryover ?? false, usesCurrentRules(g) && !g.netBirdies);
          results.vegasResult ??= r;
          add('vegas', vegasPayments(players, r));
        }
        break;
      }
      case 'nines': {
        if (n === 3) {
          const r = calculateNines(scores, players, holeInfo.length, stakes, netFor(g));
          results.ninesResult ??= r;
          add('nines', fromStandings(r));
        }
        break;
      }
      case 'defender': {
        if (n === 3 || n === 4) {
          const r = calculateDefender(scores, players, holeInfo.length, stakes, netFor(g));
          results.defenderResult ??= r;
          add('defender', fromStandings(r));
        }
        break;
      }
      case 'sixes': {
        if (n === 4) {
          const r = calculateSixes(
            scores, players, holeInfo.length, stakes, netFor(g),
            usesCurrentRules(g) && g.sixesPayout !== 'per_hole' ? { per: 'segment', final } : { per: 'per_hole' },
          );
          results.sixesResult ??= r;
          add('sixes', fromStandings(r));
        }
        break;
      }
      case 'custom': {
        if (!g.spec) break;
        const { transfers } = settleCustomGame({
          spec: g.spec, playerIds: players.map(p => p.id), scores, holeInfo, stake: stakes, final,
          // The spec decides net or gross (and quota needs the strokes either way).
          strokes: strokesForGame({ ...g, useNet: true }, players, holeInfo),
          payDecided: usesCurrentRules(g),
        });
        add('custom', transfers);
        break;
      }
      case 'house': {
        if (!g.activePrimitives?.length || holeInfo.length === 0) break;
        try {
          const r = calculateHouseGame(
            scores, players, holeInfo, buildScoringConfig(g.activePrimitives), round.slope ?? 113, holesInRound,
            g.bbbResults?.filter(b => b.holeNumber <= throughHole),
            usesCurrentRules(g) ? { final } : undefined,
          );
          results.houseGameResult ??= r;
          add('houseGame', houseGamePayments(r));
        } catch (err) {
          logger.error('[roundMoney] house game calculation failed', err);
        }
        break;
      }
    }
  }

  add('propBets', propBetPayments(players, propBets));

  const breakdown = new Map(players.map(p => [p.id, emptyBreakdown()]));
  for (const p of payments) {
    const from = breakdown.get(p.from);
    const to = breakdown.get(p.to);
    if (!from || !to || p.from === p.to) continue;
    from[p.game] -= p.amount; from.total -= p.amount;
    to[p.game] += p.amount; to.total += p.amount;
  }
  for (const b of breakdown.values()) {
    for (const k of [...MONEY_GAMES, 'total'] as const) b[k] = cents(b[k]) || 0;
  }
  const totals = new Map([...breakdown].map(([id, b]) => [id, b.total]));

  return { final, throughHole, players, results, payments, breakdown, totals, settlements: netPayments(players, payments) };
}

/** Payments for one game as who-pays-whom rows (not netted against other games). */
export function gameSettlements(money: RoundMoney, game: MoneyGame): NetSettlement[] {
  return netPayments(money.players, money.payments.filter(p => p.game === game));
}
