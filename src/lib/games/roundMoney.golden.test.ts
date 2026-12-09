/**
 * Golden rounds: hand-checked money for whole rounds.
 *
 * Every expected number is worked out from the game's rules in the comments, not
 * copied from the code's output. Each round is run through all four places a golfer
 * sees money, the way each screen calls it:
 *   1. live tracker  (MoneyTracker → calculateLiveMoney, through the latest scored hole)
 *   2. preview       (Scorecard finish overlay → useSettlementPreview)
 *   3. settle-up     (RoundComplete → useRoundCompleteSettlements)
 *   4. dashboard     (RoundDashboard → useRoundMoney)
 * and each must give the same per-player totals, summing to zero.
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { GameConfig, HoleInfo, Player, Press, Round, Score } from '@/types/golf';
import type { PropBet } from '@/types/betting';
import { mkRound } from '@/test/roundFixtures';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
import { buildLedgerEntries } from '@/lib/buildLedgerEntries';
import { liveMoneyThroughHole } from '@/lib/scorecardProgress';
import { multiNassauSpec } from '@/lib/roundPlan/games';
import { calculateLiveMoney } from './moneyTracker';
import { lastHoleOf } from './roundMoney';
import { checkAutoPress } from './nassau';
import type { NetSettlement } from './moneyLedger';
import { useSettlementPreview } from '@/hooks/useSettlementPreview';
import { useRoundCompleteSettlements } from '@/hooks/useRoundCompleteState';
import { useRoundMoney } from '@/hooks/useRoundMoney';

// ─── Fixtures ────────────────────────────────────────────────────────────────

/** Holes with the given pars; stroke index = hole number unless given. */
function course(pars: number[], si?: number[]): HoleInfo[] {
  return pars.map((par, i) => ({ number: i + 1, par, handicap: si?.[i] ?? i + 1 }));
}
const par4s = (n: number) => course(Array(n).fill(4));

function player(id: string, name: string, orderIndex: number, extra: Partial<Player> = {}): Player {
  return { id, roundId: 'r1', name, orderIndex, ...extra };
}

/** One row of gross scores per player, hole 1 first. */
function card(rows: Record<string, number[]>): Score[] {
  return Object.entries(rows).flatMap(([playerId, strokes]) =>
    strokes.map((s, i) => ({ id: `${playerId}-${i + 1}`, roundId: 'r1', playerId, holeNumber: i + 1, strokes: s })));
}

/** `n` holes of 4s, with the listed holes changed: fours(18, { 3: 5 }). */
function fours(n: number, changes: Record<number, number> = {}): number[] {
  return Array.from({ length: n }, (_, i) => changes[i + 1] ?? 4);
}

function prop(type: PropBet['type'], holeNumber: number, stakes: number, winnerId: string | null): PropBet {
  return { id: `${type}-${holeNumber}`, roundId: 'r1', type, holeNumber, stakes, winnerId, createdAt: new Date('2026-11-01') };
}

interface GoldenRound {
  round: Round;
  players: Player[];
  scores: Score[];
  propBets?: PropBet[];
}

const cents = (n: number) => Math.round(n * 100) / 100;

function totalsFromSettlements(settlements: NetSettlement[], players: Player[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(players.map(p => [p.id, 0]));
  for (const s of settlements) {
    out[s.fromPlayerId] = cents(out[s.fromPlayerId] - s.amount);
    out[s.toPlayerId] = cents(out[s.toPlayerId] + s.amount);
  }
  return out;
}

const fromMap = (m: Map<string, number>) => Object.fromEntries([...m].map(([k, v]) => [k, cents(v)]));

/** The round's money from each of the four screens. */
function allPaths({ round, players, scores, propBets = [] }: GoldenRound) {
  const presses = round.presses;
  // The scorecard passes players built by the shared builder.
  const playersWithScores = buildPlayersWithScores(round, players, scores);

  // 1. Live tracker, on the last hole (it shows money through the latest scored hole).
  const through = liveMoneyThroughHole(scores, lastHoleOf(round), round.holeInfo.length);
  const live = calculateLiveMoney({ round, players: playersWithScores, scores, propBets }, through);

  // 2. Finish overlay preview.
  const preview = renderHook(() => useSettlementPreview({ round, playersWithScores, scores, propBets })).result.current;

  // 3. Results screen.
  const ghostPlayerIds = new Set(players.filter(p => p.isGhost).map(p => p.id));
  const complete = renderHook(() => useRoundCompleteSettlements({
    round, rawPlayers: players, rawScores: scores, presses, ghostPlayerIds, propBets,
  })).result.current;

  // 4. Finished-round dashboard.
  const dashboard = renderHook(() => useRoundMoney({ round, players, scores, presses, propBets })).result.current!;

  return {
    totals: {
      live: Object.fromEntries(live.players.map(p => [p.playerId, cents(p.currentBalance)])),
      preview: totalsFromSettlements(preview, players),
      settleUp: totalsFromSettlements(complete.settlements, players),
      settleUpMoney: fromMap(complete.money!.totals),
      dashboard: totalsFromSettlements(dashboard.settlements, players),
      dashboardMoney: fromMap(dashboard.totals),
    },
    complete,
    dashboard,
  };
}

/** All four screens agree with the hand-worked totals, which sum to zero. */
function expectMoney(g: GoldenRound, expected: Record<string, number>) {
  expect(cents(Object.values(expected).reduce((a, b) => a + b, 0))).toBe(0);
  const paths = allPaths(g);
  for (const [path, totals] of Object.entries(paths.totals)) {
    expect({ path, totals }).toEqual({ path, totals: expected });
  }
  return paths;
}

// ─── Golden rounds ───────────────────────────────────────────────────────────

describe('golden rounds: every screen shows the same money', () => {
  it('1. two-player net match, $10 on the match', () => {
    // Handicaps 10 and 4 at slope 113: Al gets the 6-stroke difference on stroke
    // index 1-6 (holes 1-6). Al makes 4,4 on 1-2 (net 3,3: wins both) and 5s on 3-6
    // (net 4: halved). Bo wins 10 with a 3. Everything else halved. Al wins 1 up.
    // (Gross, Bo would win 3-6 and 10: the net flag matters.) Flat stake: Bo pays $10.
    const al = player('al', 'Al', 0, { handicap: 10 });
    const bo = player('bo', 'Bo', 1, { handicap: 4 });
    const round = mkRound([{ id: 'm', type: 'match', stakes: 10, useNet: true }], par4s(18), { matchPlay: true });
    const scores = card({ al: fours(18, { 3: 5, 4: 5, 5: 5, 6: 5 }), bo: fours(18, { 10: 3 }) });
    expectMoney({ round, players: [al, bo], scores }, { al: 10, bo: -10 });
  });

  it('2. two-player Nassau with an auto-press, $5 a bet', () => {
    // Gross stroke totals per nine. Bo bogeys 1 and 2 and is 2 down: the auto-press
    // starts on hole 3 and runs to 18. Bo birdies 10 and 11.
    // Front: Al 36, Bo 38 → Al $5. Back: Al 36, Bo 34 → Bo $5. Overall 72-72: no bet.
    // Press (3-18): Al 64, Bo 28 + 34 = 62 → Bo $5. Al -5, Bo +5.
    const al = player('al', 'Al', 0);
    const bo = player('bo', 'Bo', 1);
    const scores = card({ al: fours(18), bo: fours(18, { 1: 5, 2: 5, 10: 3, 11: 3 }) });
    const press = checkAutoPress(scores.filter(s => s.holeNumber <= 2), [al, bo], 5, [], 18) as Press;
    expect(press).toMatchObject({ startHole: 3, initiatedBy: 'bo', stakes: 5, status: 'active' });
    const round = mkRound([{ id: 'n', type: 'nassau', stakes: 5, useNet: false, autoPress: true }], par4s(18), { presses: [press] });
    expectMoney({ round, players: [al, bo], scores }, { al: -5, bo: 5 });
  });

  it('3. foursome skins with carryovers, $1 a skin', () => {
    // A wins 1 (1 skin). 2-3 tie, B wins 4 (3). 5-8 tie, C wins 9 (5). 10-16 tie, D wins
    // 17 (8). 18 ties: that skin is never won, so it's refunded. 17 skins awarded.
    // Each skin: the other three pay $1. Net = 4 × skins won - 17:
    // A 4-17 = -13, B 12-17 = -5, C 20-17 = +3, D 32-17 = +15.
    const ps = ['a', 'b', 'c', 'd'].map((id, i) => player(id, id.toUpperCase(), i));
    const round = mkRound([{ id: 's', type: 'skins', stakes: 1, carryover: true, useNet: false }], par4s(18));
    const scores = card({ a: fours(18, { 1: 3 }), b: fours(18, { 4: 3 }), c: fours(18, { 9: 3 }), d: fours(18, { 17: 3 }) });
    expectMoney({ round, players: ps, scores }, { a: -13, b: -5, c: 3, d: 15 });
  });

  const teams = [
    { id: 't1', name: 'A & B', playerIds: ['a', 'b'], color: '#000' },
    { id: 't2', name: 'C & D', playerIds: ['c', 'd'], color: '#000' },
  ];

  it('4. fourball best ball, $10 a man on the match', () => {
    // Best ball per side. A birdies 1 and 4, B birdies 3 (A & B win 3 holes); C birdies 2.
    // A & B are 2 up with 1 to play after 17: won 2&1. Each loser pays $10, $5 to each
    // winner: A, B +10; C, D -10.
    const ps = ['a', 'b', 'c', 'd'].map((id, i) => player(id, id.toUpperCase(), i));
    const round = mkRound([{
      id: 'm', type: 'match', stakes: 10, useNet: false, matchPlayFormat: 'fourball', matchPlayTeams: teams,
    }], par4s(18));
    const scores = card({ a: fours(18, { 1: 3, 4: 3 }), b: fours(18, { 3: 3 }), c: fours(18, { 2: 3 }), d: fours(18) });
    const { dashboard } = expectMoney({ round, players: ps, scores }, { a: 10, b: 10, c: -10, d: -10 });
    expect(dashboard.results.matchResult).toMatchObject({ winnerId: 't1', holesUp: 2 });
  });

  it('5. fourball low total, $5 a hole up, a man', () => {
    // Partners' scores added. 1: 8-7 C & D. 2: 7-8 A & B. 3: 8-9 A & B. 4: A 3 + B 6 = 9
    // vs 8, C & D (best ball would give it to A & B). 5, 6, 7: A & B. Rest 8-8.
    // A & B win 5, C & D win 2: 3 up. Per hole: each loser pays 3 × $5 = $15, split
    // between the winners: A, B +15; C, D -15.
    const ps = ['a', 'b', 'c', 'd'].map((id, i) => player(id, id.toUpperCase(), i));
    const round = mkRound([{
      id: 'm', type: 'match', stakes: 5, useNet: false, matchPlayFormat: 'fourball', matchPlayTeams: teams,
      teamScoring: 'aggregate', matchPayout: 'per_hole',
    }], par4s(18));
    const scores = card({
      a: fours(18, { 2: 3, 4: 3, 7: 3 }),
      b: fours(18, { 4: 6, 5: 3 }),
      c: fours(18, { 1: 3 }),
      d: fours(18, { 3: 5, 6: 5 }),
    });
    expectMoney({ round, players: ps, scores }, { a: 15, b: 15, c: -15, d: -15 });
  });

  it('6. Sixes + team match (the QA round): Sam is up $22', () => {
    // tests/qa/mockBackend.ts. Slope 136, rating 72.7, par 72. Course handicaps
    // round(HI × 136/113 + 0.7): Sam 8.4 → 11, Jack 12.1 → 15, James 6.3 → 8, Tim 17.8 → 22.
    // Net match, Sam & Jack vs James & Tim, best ball: Sam & Jack win 1, 6, 7, 10, 17;
    // James & Tim win 2, 4: Sam & Jack win 3&1. $20 a man: Sam, Jack +20; James, Tim -20.
    // Net Sixes, $2 a hole of margin per man:
    //   1-6 Sam & Jack v James & Tim: 2-2, halved.
    //   7-12 Sam & James v Jack & Tim: 3-1 (8, 9, 10 v 7) → Sam, James +4; Jack, Tim -4.
    //   13-18 Sam & Tim v Jack & James: 0-1 (17) → Jack, James +2; Sam, Tim -2.
    //   Sam +2, Jack -2, James +6, Tim -6.
    // Totals: Sam +22, Jack +18, James -14, Tim -26.
    const pars = [4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
    const si = [9, 3, 13, 17, 1, 11, 15, 5, 7, 10, 4, 18, 2, 12, 8, 16, 14, 6];
    const ps = [
      player('p1', 'Sam Carter', 0, { handicap: 8.4, profileId: 'u-sam' }),
      player('p2', 'Jack Turner', 1, { handicap: 12.1, profileId: 'u-jack' }),
      player('p3', 'James Reid', 2, { handicap: 6.3, profileId: 'u-james' }),
      player('p4', 'Tim Shaw', 3, { handicap: 17.8, profileId: 'u-tim' }),
    ];
    const round = mkRound([
      { id: 'g1', type: 'match', stakes: 20, useNet: true, matchPlayFormat: 'fourball', matchPlayTeams: [
        { id: 'team-a', name: 'Sam & Jack', playerIds: ['p1', 'p2'], color: '#22C55E' },
        { id: 'team-b', name: 'James & Tim', playerIds: ['p3', 'p4'], color: '#6366F1' },
      ] },
      { id: 'g2', type: 'sixes', stakes: 2, useNet: true },
    ], course(pars, si), { slope: 136, rating: 72.7, matchPlay: true, stakes: 20, handicapMode: 'auto' });
    const scores = card({
      p1: [4, 5, 4, 3, 5, 4, 3, 5, 4, 3, 5, 3, 5, 4, 4, 3, 4, 5],
      p2: [5, 5, 5, 4, 4, 5, 3, 6, 5, 5, 4, 4, 6, 5, 5, 4, 4, 6],
      p3: [4, 4, 4, 3, 4, 5, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 5],
      p4: [6, 6, 5, 3, 5, 6, 4, 6, 5, 5, 5, 4, 6, 5, 6, 4, 5, 6],
    });
    const { complete } = expectMoney({ round, players: ps, scores }, { p1: 22, p2: 18, p3: -14, p4: -26 });
    expect(complete.money!.breakdown.get('p1')).toMatchObject({ match: 20, sixes: 2, total: 22 });
  });

  it('7. custom game: Nassau with three players, $5 a bet', () => {
    // multiNassauSpec: everyone plays every hole; a hole goes to the outright low score;
    // the player who wins the most holes in a bet collects $5 from each other player.
    // Front: A wins 1, 2; B wins 3 → A. Back: C wins 10, 11, 12; B wins 13 → C.
    // Total: A 2, B 2, C 3 → C. A +10 - 5 - 5 = 0; B -15; C -5 + 10 + 10 = +15.
    const ps = ['a', 'b', 'c'].map((id, i) => player(id, id.toUpperCase(), i));
    const round = mkRound([{ id: 'x', type: 'custom', stakes: 5, spec: multiNassauSpec(18) }], par4s(18));
    const scores = card({
      a: fours(18, { 1: 3, 2: 3 }),
      b: fours(18, { 3: 3, 13: 3 }),
      c: fours(18, { 10: 3, 11: 3, 12: 3 }),
    });
    expectMoney({ round, players: ps, scores }, { a: 0, b: -15, c: 15 });
  });

  it('8. prop bets, including a snake', () => {
    // Greenie on 3, A, $2: B and C pay A $2 (A +4). Sandie on 5, B, $1: A and C pay B $1
    // (B +2). Snake on 7, C, $3: a penalty, so C pays A and B $3 each (C -6). A barkie
    // with nobody recorded pays nothing. A +4 - 1 + 3 = +6; B -2 + 2 + 3 = +3;
    // C -2 - 1 - 6 = -9.
    const ps = ['a', 'b', 'c'].map((id, i) => player(id, id.toUpperCase(), i));
    const round = mkRound([], par4s(18));
    const scores = card({ a: fours(18), b: fours(18), c: fours(18) });
    const propBets = [prop('greenie', 3, 2, 'a'), prop('sandie', 5, 1, 'b'), prop('snake', 7, 3, 'c'), prop('barkie', 9, 5, null)];
    expectMoney({ round, players: ps, scores, propBets }, { a: 6, b: 3, c: -9 });
  });

  it('9. a ghost round: the ghost pot stays off the group tab', () => {
    // Skins $1 with a ghost (scored at net par: 4s). A wins 1, the ghost wins 2 and 3
    // (everyone else 5), B wins 4. 4 skins awarded: net = 4 × skins - 4:
    // A 0, B 0, ghost +4, C -4. Greenie on 3, A, $1: B, C and the ghost pay A $1.
    // Totals: A +3, B -1, C -5, ghost +3.
    const ps = [
      player('a', 'Ann', 0, { profileId: 'prof-a' }),
      player('b', 'Ben', 1, { profileId: 'prof-b' }),
      player('c', 'Cal', 2, { profileId: 'prof-c' }),
      player('g', 'Ghost', 3, { isGhost: true }),
    ];
    const round = mkRound([{ id: 's', type: 'skins', stakes: 1, carryover: true, useNet: false }], par4s(18), { createdBy: 'prof-a' });
    const scores = card({
      a: fours(18, { 1: 3, 2: 5, 3: 5 }),
      b: fours(18, { 2: 5, 3: 5, 4: 3 }),
      c: fours(18, { 2: 5, 3: 5 }),
      g: fours(18),
    });
    const { complete } = expectMoney({ round, players: ps, scores, propBets: [prop('greenie', 3, 1, 'a')] }, { a: 3, b: -1, c: -5, g: 3 });

    // Results screen: Cal's $4 to the ghost is the pot; what the ghost "owes" Ann is
    // paid by nobody; between real players, Ben and Cal each owe Ann $1.
    expect(complete.ghostPotAmount).toBe(4);
    expect(complete.ghostPotEntries.map(s => [s.fromPlayerId, s.amount])).toEqual([['c', 4]]);
    expect(complete.nonGhostSettlements.map(s => [s.fromPlayerId, s.toPlayerId, s.amount]).sort())
      .toEqual([['b', 'a', 1], ['c', 'a', 1]]);

    // Group tab: the same split. Ann +2, Ben -1, Cal -1 (sums to zero), pot reported apart.
    const tab = buildLedgerEntries(complete.settlements, ps, round.createdBy);
    expect(tab.ok).toBe(true);
    if (!tab.ok) return;
    expect(Object.fromEntries(tab.entries.map(e => [e.profileId, e.amount]))).toEqual({ 'prof-a': 2, 'prof-b': -1, 'prof-c': -1 });
    expect(tab.ghostPot).toBe(4);
  });

  it('10. a 9-hole round: net Nassau (one bet) and net match', () => {
    // Nine holes halve the course handicaps: Al 10 → 5, Bo 4 → 2. Al gets the 3-stroke
    // difference on stroke index 1-3. Al 5,5,5 then 4s (net 36); Bo 4s with a 5 on 9 (37).
    // Nassau: one bet on nine holes, Al by a stroke: $5. Match: 1-8 halved, Al wins 9:
    // 1 up, $10. Al +15, Bo -15. (Gross, Bo would win both.)
    const al = player('al', 'Al', 0, { handicap: 10 });
    const bo = player('bo', 'Bo', 1, { handicap: 4 });
    const round = mkRound([
      { id: 'n', type: 'nassau', stakes: 5, useNet: true },
      { id: 'm', type: 'match', stakes: 10, useNet: true },
    ], par4s(9), { matchPlay: true });
    expect(round.holes).toBe(9);
    const scores = card({ al: fours(9, { 1: 5, 2: 5, 3: 5 }), bo: fours(9, { 9: 5 }) });
    expectMoney({ round, players: [al, bo], scores }, { al: 15, bo: -15 });
  });
});
