/**
 * The 10 golden rounds from src/lib/games/roundMoney.golden.test.ts (hand-checked
 * money, worked out in that file's comments), run through computeRoundMoney the
 * way the native app calls it. Used by:
 *   - scripts/check-engine.ts (CI / bun, `bun run check:engine`)
 *   - the in-app "Engine check" screen, so the check runs under Hermes on a phone.
 * Keep the expected totals in step with the web golden test.
 */
import type { GameConfig, HoleInfo, Player, Press, Round, Score, PropBet } from './index';
import { computeRoundMoney } from './index';
import { checkAutoPress } from '@/lib/games/nassau';
import { multiNassauSpec } from '@/lib/roundPlan/games';

const course = (pars: number[], si?: number[]): HoleInfo[] => pars.map((par, i) => ({ number: i + 1, par, handicap: si?.[i] ?? i + 1 }));
const par4s = (n: number) => course(Array(n).fill(4));
const player = (id: string, name: string, orderIndex: number, extra: Partial<Player> = {}): Player => ({ id, roundId: 'r1', name, orderIndex, ...extra });
const card = (rows: Record<string, number[]>): Score[] => Object.entries(rows).flatMap(([playerId, strokes]) =>
  strokes.map((s, i) => ({ id: `${playerId}-${i + 1}`, roundId: 'r1', playerId, holeNumber: i + 1, strokes: s })));
const fours = (n: number, ch: Record<number, number> = {}) => Array.from({ length: n }, (_, i) => ch[i + 1] ?? 4);
const prop = (type: PropBet['type'], holeNumber: number, stakes: number, winnerId: string | null): PropBet =>
  ({ id: `${type}-${holeNumber}`, roundId: 'r1', type, holeNumber, stakes, winnerId, createdAt: new Date('2026-11-01') });
const mkRound = (games: GameConfig[], holeInfo: HoleInfo[], extra: Partial<Round> = {}): Round => ({
  id: 'r1', courseId: 'c1', courseName: 'Test GC', holes: holeInfo.length <= 9 ? 9 : 18,
  strokePlay: true, matchPlay: false, status: 'active', createdAt: new Date('2026-11-01'), joinCode: 'TEST',
  holeInfo, games, presses: [], slope: 113, ...extra,
});
const four = ['a', 'b', 'c', 'd'].map((id, i) => player(id, id.toUpperCase(), i));
const three = ['a', 'b', 'c'].map((id, i) => player(id, id.toUpperCase(), i));
const teams = [
  { id: 't1', name: 'A & B', playerIds: ['a', 'b'], color: '#000' },
  { id: 't2', name: 'C & D', playerIds: ['c', 'd'], color: '#000' },
];

export interface GoldenCase { name: string; round: Round; players: Player[]; scores: Score[]; propBets?: PropBet[]; expected: Record<string, number> }

export function goldenCases(): GoldenCase[] {
  const al = player('al', 'Al', 0, { handicap: 10 }), bo = player('bo', 'Bo', 1, { handicap: 4 });
  const al2 = player('al', 'Al', 0), bo2 = player('bo', 'Bo', 1);
  const nassauScores = card({ al: fours(18), bo: fours(18, { 1: 5, 2: 5, 10: 3, 11: 3 }) });
  const press = checkAutoPress(nassauScores.filter(s => s.holeNumber <= 2), [al2, bo2], 5, [], 18) as Press;
  const qa = [
    player('p1', 'Sam Carter', 0, { handicap: 8.4, profileId: 'u-sam' }),
    player('p2', 'Jack Turner', 1, { handicap: 12.1, profileId: 'u-jack' }),
    player('p3', 'James Reid', 2, { handicap: 6.3, profileId: 'u-james' }),
    player('p4', 'Tim Shaw', 3, { handicap: 17.8, profileId: 'u-tim' }),
  ];
  const ghost = [
    player('a', 'Ann', 0, { profileId: 'prof-a' }), player('b', 'Ben', 1, { profileId: 'prof-b' }),
    player('c', 'Cal', 2, { profileId: 'prof-c' }), player('g', 'Ghost', 3, { isGhost: true }),
  ];
  return [
    { name: 'Net match, $10', players: [al, bo], expected: { al: 10, bo: -10 },
      round: mkRound([{ id: 'm', type: 'match', stakes: 10, useNet: true }], par4s(18), { matchPlay: true }),
      scores: card({ al: fours(18, { 3: 5, 4: 5, 5: 5, 6: 5 }), bo: fours(18, { 10: 3 }) }) },
    { name: 'Nassau + auto-press, $5', players: [al2, bo2], expected: { al: -5, bo: 5 }, scores: nassauScores,
      round: mkRound([{ id: 'n', type: 'nassau', stakes: 5, useNet: false, autoPress: true }], par4s(18), { presses: [press] }) },
    { name: 'Skins with carryovers, $1', players: four, expected: { a: -13, b: -5, c: 3, d: 15 },
      round: mkRound([{ id: 's', type: 'skins', stakes: 1, carryover: true, useNet: false }], par4s(18)),
      scores: card({ a: fours(18, { 1: 3 }), b: fours(18, { 4: 3 }), c: fours(18, { 9: 3 }), d: fours(18, { 17: 3 }) }) },
    { name: 'Fourball best ball, $10 a man', players: four, expected: { a: 10, b: 10, c: -10, d: -10 },
      round: mkRound([{ id: 'm', type: 'match', stakes: 10, useNet: false, matchPlayFormat: 'fourball', matchPlayTeams: teams }], par4s(18)),
      scores: card({ a: fours(18, { 1: 3, 4: 3 }), b: fours(18, { 3: 3 }), c: fours(18, { 2: 3 }), d: fours(18) }) },
    { name: 'Low total, $5 a hole up', players: four, expected: { a: 15, b: 15, c: -15, d: -15 },
      round: mkRound([{ id: 'm', type: 'match', stakes: 5, useNet: false, matchPlayFormat: 'fourball', matchPlayTeams: teams, teamScoring: 'aggregate', matchPayout: 'per_hole' }], par4s(18)),
      scores: card({ a: fours(18, { 2: 3, 4: 3, 7: 3 }), b: fours(18, { 4: 6, 5: 3 }), c: fours(18, { 1: 3 }), d: fours(18, { 3: 5, 6: 5 }) }) },
    { name: 'Sixes + team match (QA round)', players: qa, expected: { p1: 22, p2: 18, p3: -14, p4: -26 },
      round: mkRound([
        { id: 'g1', type: 'match', stakes: 20, useNet: true, matchPlayFormat: 'fourball', matchPlayTeams: [
          { id: 'team-a', name: 'Sam & Jack', playerIds: ['p1', 'p2'], color: '#22C55E' },
          { id: 'team-b', name: 'James & Tim', playerIds: ['p3', 'p4'], color: '#6366F1' },
        ] },
        { id: 'g2', type: 'sixes', stakes: 2, useNet: true },
      ], course([4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5], [9, 3, 13, 17, 1, 11, 15, 5, 7, 10, 4, 18, 2, 12, 8, 16, 14, 6]),
      { slope: 136, rating: 72.7, matchPlay: true, stakes: 20, handicapMode: 'auto' }),
      scores: card({
        p1: [4, 5, 4, 3, 5, 4, 3, 5, 4, 3, 5, 3, 5, 4, 4, 3, 4, 5],
        p2: [5, 5, 5, 4, 4, 5, 3, 6, 5, 5, 4, 4, 6, 5, 5, 4, 4, 6],
        p3: [4, 4, 4, 3, 4, 5, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 5],
        p4: [6, 6, 5, 3, 5, 6, 4, 6, 5, 5, 5, 4, 6, 5, 6, 4, 5, 6],
      }) },
    { name: '3-player Nassau (custom), $5', players: three, expected: { a: 0, b: -15, c: 15 },
      round: mkRound([{ id: 'x', type: 'custom', stakes: 5, spec: multiNassauSpec(18) }], par4s(18)),
      scores: card({ a: fours(18, { 1: 3, 2: 3 }), b: fours(18, { 3: 3, 13: 3 }), c: fours(18, { 10: 3, 11: 3, 12: 3 }) }) },
    { name: 'Prop bets incl. snake', players: three, expected: { a: 6, b: 3, c: -9 },
      round: mkRound([], par4s(18)), scores: card({ a: fours(18), b: fours(18), c: fours(18) }),
      propBets: [prop('greenie', 3, 2, 'a'), prop('sandie', 5, 1, 'b'), prop('snake', 7, 3, 'c'), prop('barkie', 9, 5, null)] },
    { name: 'Ghost round', players: ghost, expected: { a: 3, b: -1, c: -5, g: 3 },
      round: mkRound([{ id: 's', type: 'skins', stakes: 1, carryover: true, useNet: false }], par4s(18), { createdBy: 'prof-a' }),
      scores: card({ a: fours(18, { 1: 3, 2: 5, 3: 5 }), b: fours(18, { 2: 5, 3: 5, 4: 3 }), c: fours(18, { 2: 5, 3: 5 }), g: fours(18) }),
      propBets: [prop('greenie', 3, 1, 'a')] },
    { name: '9 holes: net Nassau + match', players: [al, bo], expected: { al: 15, bo: -15 },
      round: mkRound([{ id: 'n', type: 'nassau', stakes: 5, useNet: true }, { id: 'm', type: 'match', stakes: 10, useNet: true }], par4s(9), { matchPlay: true }),
      scores: card({ al: fours(9, { 1: 5, 2: 5, 3: 5 }), bo: fours(9, { 9: 5 }) }) },
  ];
}

export interface GoldenResult { name: string; ok: boolean; got: Record<string, number>; expected: Record<string, number> }

const cents = (n: number) => Math.round(n * 100) / 100;

export function runGoldenRounds(): GoldenResult[] {
  return goldenCases().map(c => {
    const money = computeRoundMoney({ round: c.round, players: c.players, scores: c.scores, propBets: c.propBets ?? [] });
    const got = Object.fromEntries(c.players.map(p => [p.id, cents(money.totals.get(p.id) ?? 0)]));
    const ok = c.players.every(p => got[p.id] === c.expected[p.id]);
    return { name: c.name, ok, got, expected: c.expected };
  });
}
