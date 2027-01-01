/**
 * One-on-one bets inside a bigger group (docs/scoring-rules.md, rules 1-3).
 *
 * In a Nassau or a singles match with three or more, every pair plays its own bet with
 * its own strokes (off the lower of the two) and its own presses.
 */
import type { GameConfig, HoleInfo, PlayerWithScores, Press, Score } from '@/types/golf';
import { calculateMatchPlay, type MatchPlayResult } from './matchPlay';
import { strokesForGame } from './gameStrokes';
import { singlesMatchPayments, type Payment } from './moneyLedger';
import type { NassauResult, NassauSegment } from './nassau';
import type { StrokesPerHoleMap } from './skins';

/** Every pair of players, in seat order. */
export function playerPairs<P>(players: P[]): [P, P][] {
  return players.flatMap((a, i) => players.slice(i + 1).map((b): [P, P] => [a, b]));
}

export interface NassauBet {
  label: string;
  from: number;
  to: number;
  /** Set on a press: the side that was down and pressed. */
  pressedBy?: string;
  /** Who leads now, and by how many holes (or strokes). */
  leaderId: string | null;
  margin: number;
  holesPlayed: number;
  /** The lead can no longer be caught, or every hole is in. */
  decided: boolean;
}

export interface NassauPair {
  players: [string, string];
  /** Front, back and overall (one bet on a nine-hole round), then the presses in order. */
  bets: NassauBet[];
}

export interface NassauRules {
  scoring: 'holes' | 'strokes';
  /** Holes (or strokes) down that start a press by itself. Null = no automatic presses. */
  pressAt: number | null;
  /** Most automatic presses in the pair's round. Null = no limit. */
  maxPresses?: number | null;
  /** A press also starts after a birdie: holes on which each player made one. */
  birdies?: Map<string, Set<number>>;
  /** Presses the players called. */
  called?: Pick<Press, 'startHole' | 'initiatedBy'>[];
}

/** One pair's Nassau. */
export function nassauPair(
  [a, b]: [string, string], scores: Score[], holes: number[], strokes: StrokesPerHoleMap | undefined, rules: NassauRules,
): NassauPair {
  const net = (id: string) => new Map(scores.filter(s => s.playerId === id)
    .map(s => [s.holeNumber, s.strokes - (strokes?.get(id)?.get(s.holeNumber) ?? 0)]));
  const netA = net(a);
  const netB = net(b);
  /** What a hole is worth to `a`: +1 won, -1 lost (or the stroke difference). Null = not played. */
  const value = (h: number): number | null => {
    const x = netA.get(h);
    const y = netB.get(h);
    if (x === undefined || y === undefined) return null;
    return rules.scoring === 'strokes' ? y - x : Math.sign(y - x);
  };
  const score = (from: number, to: number, through = Infinity) => {
    const inBet = holes.filter(h => h >= from && h <= to);
    const played = inBet.filter(h => h <= through && value(h) !== null);
    return { up: played.reduce((sum, h) => sum + value(h)!, 0), played: played.length, left: inBet.length - played.length };
  };
  const bet = (label: string, from: number, to: number, pressedBy?: string): NassauBet => {
    const { up, played, left } = score(from, to);
    return {
      label, from, to, pressedBy,
      leaderId: up > 0 ? a : up < 0 ? b : null,
      margin: Math.abs(up),
      holesPlayed: played,
      // Strokes can swing by any amount on one hole, so a stroke bet needs every hole.
      decided: played > 0 && (left === 0 || (rules.scoring === 'holes' && Math.abs(up) > left)),
    };
  };

  const last = holes[holes.length - 1] ?? 0;
  const full = last > 9;
  const nines = full ? [{ label: 'Front 9', from: 1, to: 9 }, { label: 'Back 9', from: 10, to: last }] : [{ label: 'Front 9', from: 1, to: last }];
  const bets = nines.map(n => bet(n.label, n.from, n.to));
  if (full) bets.push(bet('Overall', 1, last));

  // Presses ride on the nine being played: each starts on the next hole and ends with the
  // nine. Going down on the overall bet doesn't add one (on the front it's the same holes).
  let automatic = 0;
  for (const nine of nines) {
    const open: { from: number; pressedBy?: string }[] = [{ from: nine.from }];
    for (const c of rules.called ?? []) {
      if (c.startHole > nine.from && c.startHole < nine.to) open.push({ from: c.startHole, pressedBy: c.initiatedBy });
    }
    const start = (from: number, pressedBy: string) => {
      // Nothing starts on the last hole of a nine, and a hole starts at most one press.
      if (from >= nine.to || open.some(p => p.from === from)) return;
      if (rules.maxPresses != null && automatic >= rules.maxPresses) return;
      open.push({ from, pressedBy });
      automatic++;
    };
    for (const h of holes.filter(n => n >= nine.from && n < nine.to)) {
      if (value(h) === null) continue;
      if (rules.pressAt !== null) {
        for (const p of open.filter(o => o.from <= h)) {
          const now = score(p.from, nine.to, h).up;
          const before = now - value(h)!;
          const down = now < 0 ? a : b;
          // Only when this hole is what took them there.
          if (Math.abs(now) >= rules.pressAt && !(Math.abs(before) >= rules.pressAt && Math.sign(before) === Math.sign(now))) start(h + 1, down);
        }
      }
      for (const id of [a, b]) if (rules.birdies?.get(id)?.has(h)) start(h + 1, id);
    }
    open.slice(1).sort((x, y) => x.from - y.from)
      .forEach(p => bets.push(bet(`Press from ${p.from}`, p.from, nine.to, p.pressedBy)));
  }
  return { players: [a, b], bets };
}

/** Who pays whom. Final: only bets that can't be lost any more. Live: whoever leads. */
export function nassauPairPayments(pair: NassauPair, stake: number, final: boolean): Payment[] {
  if (!(stake > 0)) return [];
  const [a, b] = pair.players;
  return pair.bets
    .filter(bet => bet.leaderId && (bet.decided || !final))
    .map(bet => ({ from: bet.leaderId === a ? b : a, to: bet.leaderId!, amount: stake }));
}

/** The pair as the shape the Nassau cards show. */
export function nassauResultOf(pair: NassauPair, payments: Payment[], names: Map<string, string>): NassauResult {
  const segment = (label: string): NassauSegment => {
    const b = pair.bets.find(x => x.label === label && !x.pressedBy);
    // `winnerId` has always meant "ahead", decided or not.
    return { winnerId: b?.leaderId ?? null, margin: b?.margin ?? 0, holesPlayed: b?.holesPlayed ?? 0, scores: {} };
  };
  const front9 = segment('Front 9');
  const back9 = segment('Back 9');
  const overall = pair.bets.some(b => b.label === 'Overall') ? segment('Overall') : front9;
  return {
    front9, back9, overall, presses: [],
    settlements: payments.map(p => ({
      fromPlayerId: p.from, fromPlayerName: names.get(p.from) ?? '', toPlayerId: p.to, toPlayerName: names.get(p.to) ?? '',
      amount: p.amount, description: 'Nassau',
    })),
    currentHoleStatus: {
      front9Leader: front9.winnerId, front9Margin: front9.margin,
      back9Leader: back9.winnerId, back9Margin: back9.margin,
      overallLeader: overall.winnerId, overallMargin: overall.margin,
    },
  };
}

interface PairGameInput {
  game: GameConfig;
  players: PlayerWithScores[];
  scores: Score[];
  holeInfo: HoleInfo[];
  final: boolean;
}

/** A normal Nassau: every pair's bets and the money. */
export function settleNassau({ game, players, scores, holeInfo, final, presses = [] }: PairGameInput & { presses?: Press[] }): {
  pairs: NassauPair[]; payments: Payment[];
} {
  const holes = holeInfo.map(h => h.number).sort((x, y) => x - y);
  const pairs = playerPairs(players).map(([a, b]) => nassauPair(
    [a.id, b.id], scores, holes, strokesForGame(game, [a, b], holeInfo),
    {
      scoring: game.nassauScoring ?? 'holes',
      pressAt: game.autoPress ? 2 : null,
      // A called press doesn't say against whom, so it only counts when there are two.
      // With automatic presses on, the card already has every press.
      called: players.length === 2 && !game.autoPress ? presses : [],
    },
  ));
  return { pairs, payments: pairs.flatMap(p => nassauPairPayments(p, game.stakes, final)) };
}

export interface MatchPair {
  players: [string, string];
  result: MatchPlayResult;
}

/** A singles match: every pair plays its own, each for the full stake. */
export function settleSinglesMatch({ game, players, scores, holeInfo, final, holes }: PairGameInput & { holes: 9 | 18 }): {
  pairs: MatchPair[]; payments: Payment[];
} {
  const pairs = playerPairs(players).map(([a, b]): MatchPair => ({
    players: [a.id, b.id],
    result: calculateMatchPlay(scores, [a, b], holeInfo, strokesForGame(game, [a, b], holeInfo), holes),
  }));
  const payments = pairs.flatMap(({ players: [a, b], result: r }) => {
    const winner = final ? r.winnerId : r.winnerId ?? (r.holesUp > 0 ? r.leaderId : null);
    return singlesMatchPayments(players.filter(p => p.id === a || p.id === b), winner, game.stakes);
  });
  return { pairs, payments };
}

/**
 * Who can call a press now, and the hole it would start on: the next hole nobody has
 * finished, so a press never covers a hole with a known result. They must be two down on
 * the nine being played, with at least two holes of it left.
 */
export function pressOffer(
  { game, players, scores, holeInfo, presses, currentHole }:
  Omit<PairGameInput, 'final'> & { presses: Press[]; currentHole: number },
): { playerId: string; down: number; startHole: number } | null {
  if (players.length !== 2 || game.autoPress) return null;
  const startHole = nextUnplayedHole(scores, currentHole);
  const [pair] = settleNassau({ game, players, scores, holeInfo, final: false, presses }).pairs;
  const nine = pair.bets.find(b => !b.pressedBy && b.label !== 'Overall' && startHole > b.from && startHole < b.to);
  if (!nine?.leaderId || nine.margin < 2 || presses.some(p => p.startHole === startHole)) return null;
  return { playerId: pair.players.find(id => id !== nine.leaderId)!, down: nine.margin, startHole };
}

/** The first hole after every scored one, or the hole on screen if that's later. */
export function nextUnplayedHole(scores: Score[], currentHole: number): number {
  return Math.max(currentHole, scores.reduce((max, s) => Math.max(max, s.holeNumber), 0) + 1);
}
