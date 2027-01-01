/**
 * What the Apple Watch app sees of a round (served by the `watch-api` edge function).
 *
 * The watch is a second client with no TypeScript, so everything it can't do
 * itself is decided here, on the server, with the app's own code:
 *  - money comes from `computeRoundMoney` (the one money calculation) and is
 *    formatted with `formatMoney`, so the wrist and every phone screen agree;
 *  - handicap strokes per hole come from `buildPlayersWithScores` (via the engine);
 *  - the hole to open on comes from `resumeHole`, like the phone scorecard.
 *
 * The payload is versioned (`version`). Add fields freely; never rename or remove
 * one without bumping the version, because watches on old builds keep reading it.
 */
import { withHoleStrokes } from '@/lib/games/gameStrokes';
import type { PropBet } from '@/types/betting';
import type { Player, Round, Score } from '@/types/golf';
import { computeRoundMoney, MONEY_GAMES, lastHoleOf, type MoneyGame, type RoundMoney } from '@/lib/games/roundMoney';
import { withWolfResults } from '@/lib/games/wolfRound';
import { formatMoney } from '@/lib/formatMoney';
import { liveMoneyThroughHole, resumeHole } from '@/lib/scorecardProgress';
import {
  transformPlayer, transformPress, transformRound, transformScore,
  type DbPlayer, type DbPress, type DbRound, type DbScore,
} from '@/lib/transformers';

export const WATCH_PAYLOAD_VERSION = 1;

export type DbWatchRound = DbRound & {
  created_by?: string | null;
  scorekeeper_ids?: string[] | null;
};

export interface DbPropBet {
  id: string;
  round_id: string;
  type: string;
  hole_number: number;
  stakes: number;
  description?: string | null;
  winner_id?: string | null;
  created_by?: string | null;
  created_at?: string | null;
}

export interface WatchRoundRows {
  round: DbWatchRound;
  players: DbPlayer[];
  scores: DbScore[];
  presses: DbPress[];
  propBets: DbPropBet[];
}

export interface WatchHole {
  number: number;
  par: number;
  handicap?: number;
  yardage?: number;
}

export interface WatchPlayer {
  id: string;
  name: string;
  /** "Jack", or "Jack T." when two players share a first name. */
  shortName: string;
  initials: string;
  isGhost: boolean;
  isYou: boolean;
  /** Handicap strokes received, by hole number (only holes with strokes). */
  strokes: Record<string, number>;
}

export interface WatchScore {
  playerId: string;
  hole: number;
  strokes: number;
}

export interface WatchAmount {
  playerId: string;
  amount: number;
  /** formatMoney: "+$28", "−$4.50", "$0". */
  display: string;
}

export interface WatchMoney {
  /** False when the round has no money games: the watch hides the money page. */
  hasMoney: boolean;
  throughHole: number;
  final: boolean;
  /** Net per player, highest first. Sums to zero. */
  totals: WatchAmount[];
  /** Per game, only games where money changed hands. */
  games: { key: MoneyGame; label: string; amounts: WatchAmount[] }[];
  /** Who pays whom, netted, largest first. */
  settlements: { from: string; to: string; amount: number; display: string }[];
}

export interface WatchRound {
  version: number;
  id: string;
  courseName: string;
  status: 'active' | 'complete';
  holes: WatchHole[];
  /** First hole without a score from every player (the phone scorecard's resume hole). */
  currentHole: number;
  /** Creator or a named scorekeeper: the same rule the database applies to score writes. */
  canScore: boolean;
  players: WatchPlayer[];
  scores: WatchScore[];
  money: WatchMoney;
}

export interface WatchRoundSummary {
  version: number;
  id: string;
  courseName: string;
  createdAt: string | null;
  holeCount: number;
  currentHole: number;
  /** Last hole every player has a score on (0 before the first hole is done). */
  thru: number;
  canScore: boolean;
  playerNames: string[];
}

export const GAME_LABELS: Record<MoneyGame, string> = {
  skins: 'Skins',
  nassau: 'Nassau',
  match: 'Match',
  wolf: 'Wolf',
  vegas: 'Vegas',
  nines: 'Nines',
  defender: 'Defender',
  sixes: 'Sixes',
  houseGame: 'House game',
  custom: 'Custom games',
  propBets: 'Side bets',
};

const cents = (n: number) => Math.round(n * 100) / 100;

const amount = (playerId: string, value: number): WatchAmount => {
  const a = cents(value) || 0; // no "-0"
  return { playerId, amount: a, display: formatMoney(a) };
};

/** True when the viewer may write scores (mirrors `is_scorekeeper()` in the database). */
export function canScoreRound(round: Pick<DbWatchRound, 'created_by' | 'scorekeeper_ids'>, viewerId: string): boolean {
  if (!viewerId) return false;
  return round.created_by === viewerId || (round.scorekeeper_ids ?? []).includes(viewerId);
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Short names: first names, with a last initial where two players share one. */
export function shortNames(names: string[]): string[] {
  const firsts = names.map(n => firstName(n).toLowerCase());
  return names.map((name, i) => {
    const parts = name.trim().split(/\s+/);
    const first = parts[0] ?? name;
    const clash = firsts.filter(f => f === firsts[i]).length > 1;
    if (clash && parts.length > 1) return `${first} ${parts[parts.length - 1][0].toUpperCase()}.`;
    return first;
  });
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}

function holesOf(round: Round): WatchHole[] {
  if (round.holeInfo.length > 0) {
    return [...round.holeInfo]
      .sort((a, b) => a.number - b.number)
      .map(h => ({ number: h.number, par: h.par, handicap: h.handicap, yardage: h.yardage }));
  }
  // Very old rounds have no hole info: par 4 everywhere, like the scorecard's fallback.
  return Array.from({ length: round.holes || 18 }, (_, i) => ({ number: i + 1, par: 4 }));
}

/** Same mapping as usePropBets. */
export function toPropBet(row: DbPropBet): PropBet {
  return {
    id: row.id,
    roundId: row.round_id,
    type: row.type as PropBet['type'],
    holeNumber: row.hole_number,
    stakes: row.stakes,
    description: row.description ?? null,
    winnerId: row.winner_id ?? null,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  };
}

/** The round as the phone loads it: same transforms, host id and Wolf results. */
function domainRound(rows: WatchRoundRows): { round: Round; players: Player[]; scores: Score[] } {
  const base: Round = {
    ...transformRound(rows.round),
    createdBy: rows.round.created_by ?? null,
    presses: rows.presses.map(transformPress),
  };
  const players = [...rows.players].sort((a, b) => a.order_index - b.order_index).map(transformPlayer);
  const scores = rows.scores.map(transformScore);
  return { round: withWolfResults(base, players, scores) ?? base, players, scores };
}

function moneyOf(round: Round, players: Player[], propBets: PropBet[], money: RoundMoney): WatchMoney {
  const totals = players
    .map(p => amount(p.id, money.totals.get(p.id) ?? 0))
    .sort((a, b) => b.amount - a.amount);

  const games: WatchMoney['games'] = [];
  for (const key of MONEY_GAMES) {
    const amounts = players.map(p => amount(p.id, money.breakdown.get(p.id)?.[key] ?? 0));
    if (amounts.some(a => a.amount !== 0)) {
      games.push({ key, label: GAME_LABELS[key], amounts: amounts.sort((a, b) => b.amount - a.amount) });
    }
  }

  const hasMoneyGames = (round.games ?? []).some(g => (g.stakes ?? 0) > 0 || g.type === 'custom' || g.type === 'house')
    || propBets.length > 0
    || (round.matchPlay && (round.stakes ?? 0) > 0);

  return {
    hasMoney: hasMoneyGames || games.length > 0,
    throughHole: money.throughHole,
    final: money.final,
    totals,
    games,
    settlements: money.settlements.map(s => ({
      from: s.fromPlayerId,
      to: s.toPlayerId,
      amount: cents(s.amount),
      display: formatMoney(s.amount, { signed: false }),
    })),
  };
}

/** The full round for the watch's hole and money screens. */
export function buildWatchRound(rows: WatchRoundRows, viewerId: string): WatchRound {
  const { round, players, scores } = domainRound(rows);
  const holes = holesOf(round);
  const totalHoles = lastHoleOf(round);
  const realPlayers = players.filter(p => !p.isGhost);
  const currentHole = resumeHole(scores.filter(s => realPlayers.some(p => p.id === s.playerId)), realPlayers.length, totalHoles);
  const throughHole = liveMoneyThroughHole(scores, currentHole, totalHoles);
  const propBets = rows.propBets.map(toPropBet);
  // A finished round settles as final, like the results screen; a live one through
  // the latest scored hole, like the phone's live money tracker.
  const roundMoney = computeRoundMoney({
    round, players, scores, propBets,
    throughHole: round.status === 'complete' ? undefined : throughHole,
  });
  // Strokes per hole as the phone shows them: the match's, when everyone is in one.
  const strokesById = new Map(withHoleStrokes(round, roundMoney.players).map(p => [p.id, p.strokesPerHole]));
  const shorts = shortNames(players.map(p => p.name));

  return {
    version: WATCH_PAYLOAD_VERSION,
    id: round.id,
    courseName: round.courseName,
    status: round.status,
    holes,
    currentHole,
    canScore: round.status === 'active' && canScoreRound(rows.round, viewerId),
    players: players.map((p, i) => {
      const strokes: Record<string, number> = {};
      for (const [hole, n] of strokesById.get(p.id) ?? new Map<number, number>()) {
        if (n !== 0) strokes[String(hole)] = n;
      }
      return {
        id: p.id,
        name: p.name,
        shortName: shorts[i],
        initials: initialsOf(p.name),
        isGhost: p.isGhost ?? false,
        isYou: !!viewerId && p.profileId === viewerId,
        strokes,
      };
    }),
    scores: scores
      .filter(s => s.playerId)
      .map(s => ({ playerId: s.playerId, hole: s.holeNumber, strokes: s.strokes }))
      .sort((a, b) => a.hole - b.hole),
    money: moneyOf(round, players, propBets, roundMoney),
  };
}

/** One row in the watch's list of live rounds. */
export function buildWatchRoundSummary(
  round: DbWatchRound,
  players: Pick<DbPlayer, 'id' | 'name' | 'order_index' | 'is_ghost'>[],
  scores: Pick<DbScore, 'player_id' | 'hole_number'>[],
  viewerId: string,
): WatchRoundSummary {
  const domain = transformRound(round);
  const totalHoles = lastHoleOf(domain);
  const real = [...players].filter(p => !p.is_ghost).sort((a, b) => a.order_index - b.order_index);
  const refs = scores
    .filter(s => s.player_id && real.some(p => p.id === s.player_id))
    .map(s => ({ playerId: s.player_id as string, holeNumber: s.hole_number }));
  const current = resumeHole(refs, real.length, totalHoles);
  const allDone = real.length > 0 && refs.length > 0 && Array.from({ length: totalHoles }, (_, i) => i + 1)
    .every(h => real.every(p => refs.some(r => r.holeNumber === h && r.playerId === p.id)));
  return {
    version: WATCH_PAYLOAD_VERSION,
    id: round.id,
    courseName: round.course_name,
    createdAt: round.created_at,
    holeCount: totalHoles,
    currentHole: current,
    thru: allDone ? totalHoles : current - 1,
    canScore: canScoreRound(round, viewerId),
    playerNames: shortNames(real.map(p => p.name)),
  };
}
