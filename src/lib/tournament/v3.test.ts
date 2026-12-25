import { describe, it, expect } from 'vitest';
import type { TournamentCard } from './types';
import { readConfig, DEFAULT_CONFIG, describeConfig, contestHoles } from './config';
import { allocateStrokes, adjustHandicap, scrambleHandicap } from './handicap';
import { buildLeaderboard } from './leaderboard';
import { buildTeamLeaderboard } from './teams';
import { assignFlights } from './flights';
import { fieldSkins } from './skins';
import { ryderMatches, ryderPoints } from './ryder';
import { makePairings, parseField, teeTimes } from './pairings';
import { seasonStandings } from './season';
import { computeTournament } from './board';
import { recapText } from './recap';

const pars = [4, 3, 5, 4];
const card = (key: string, gross: (number | null)[], o: Partial<TournamentCard> = {}): TournamentCard =>
  ({ entrantKey: key, name: key, roundId: 'r1', pars, gross, strokes: [0, 0, 0, 0], si: [1, 2, 3, 4], seat: 0, day: '2026-12-21', ...o });

describe('config', () => {
  it('fills defaults and clamps junk', () => {
    expect(readConfig(null)).toEqual(DEFAULT_CONFIG);
    const c = readConfig({ handicapPct: 5, flights: 9, teams: { mode: 'pairs', counts: 7 }, contests: [{ type: 'ctp', holes: 'par3s', prize: 10 }, { type: 'x' }] });
    expect(c.handicapPct).toBe(1);
    expect(c.flights).toBe(4);
    expect(c.teams).toMatchObject({ mode: 'pairs', counts: 4 });
    expect(c.contests).toHaveLength(1);
    expect(contestHoles(c.contests[0], [4, 3, 5, 3])).toEqual([2, 4]);
    expect(describeConfig(c)).toContain('4 flights by handicap');
  });
});

describe('handicaps', () => {
  it('allocates by stroke index, plus handicaps from the easiest hole', () => {
    expect(allocateStrokes(5, [1, 2, 3, 4])).toEqual([2, 1, 1, 1]);
    expect(allocateStrokes(-1, [1, 2, 3, 4])).toEqual([0, 0, 0, -1]);
    expect(adjustHandicap(20, 0.9, 15)).toBe(14);
    expect(scrambleHandicap([10, 20])).toBe(7); // 3.5 + 3
  });
});

describe('countback', () => {
  it('breaks a tie on the back half once final', () => {
    const cards = [card('Ann', [4, 3, 4, 5]), card('Bob', [5, 3, 5, 3])];
    const live = buildLeaderboard(cards, { format: 'gross', entryFee: 0, payouts: [1] });
    expect(live.map(s => s.position)).toEqual(['T1', 'T1']);
    const fin = buildLeaderboard(cards, { format: 'gross', entryFee: 10, payouts: [1], final: true, tiebreak: 'countback' });
    expect(fin.map(s => [s.name, s.position, s.payout])).toEqual([['Bob', '1', 20], ['Ann', '2', 0]]);
  });
});

describe('teams', () => {
  const four = [
    card('A', [4, 3, 6, 5], { seat: 0 }), card('B', [5, 2, 5, 4], { seat: 1 }),
    card('C', [4, 4, 5, 4], { seat: 2 }), card('D', [6, 4, 6, 6], { seat: 3 }),
  ];
  it('best ball of the pair, lowest score counts', () => {
    const lb = buildTeamLeaderboard(four, { mode: 'pairs', scoring: 'best_ball', counts: 1 }, 'gross', 0, [1], false);
    expect(lb.map(s => [s.name, s.toPar])).toEqual([['A & B', -1], ['C & D', 1]]);
  });
  it('two best balls of the group', () => {
    const lb = buildTeamLeaderboard(four, { mode: 'group', scoring: 'best_ball', counts: 2 }, 'gross', 0, [1], false);
    expect(lb[0]).toMatchObject({ gross: 8 + 5 + 10 + 8, toPar: -1 });
  });
  it('scramble takes one score a hole', () => {
    const lb = buildTeamLeaderboard(four, { mode: 'group', scoring: 'scramble', counts: 1 }, 'gross', 0, [1], false);
    expect(lb[0]).toMatchObject({ gross: 4 + 2 + 5 + 4, holesPlayed: 4 });
  });
});

describe('flights, skins, ryder', () => {
  it('splits flights by handicap', () => {
    const m = assignFlights([{ key: 'a', handicap: 20 }, { key: 'b', handicap: 2 }, { key: 'c', handicap: 10 }, { key: 'd', handicap: null }], 2);
    expect([m.get('b'), m.get('c'), m.get('a'), m.get('d')]).toEqual([0, 0, 1, 1]);
  });
  it('field skins: lone low score, ties wash', () => {
    const r = fieldSkins([card('A', [3, 3, 5, 4]), card('B', [4, 3, 4, 4], { roundId: 'r2' })], false, 40);
    expect(r.wins.map(w => [w.hole, w.key])).toEqual([[1, 'A'], [3, 'B']]);
    expect(r.byKey.get('A')).toBe(20);
  });
  it('fourball ryder match within a group', () => {
    const cards = [card('A', [3, 3, 5, 4], { seat: 0 }), card('B', [5, 3, 5, 4], { seat: 1 }), card('C', [4, 3, 5, 4], { seat: 2 }), card('D', [4, 4, 6, 5], { seat: 3 })];
    const m = ryderMatches(cards, { A: 'A', B: 'A', C: 'B', D: 'B' }, false);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ up: 1, thru: 4, result: 'A', status: '1 UP' });
    expect(ryderPoints(m)).toMatchObject({ a: 1, b: 0 });
  });
});

describe('pairings, season', () => {
  it('snake deals balanced groups with tee times', () => {
    const field = parseField('Al 2, Bo 4\nCy 6; Di 8, Ed 10, Fi 12, Gu +1, Hu');
    expect(field[6]).toEqual({ name: 'Gu', handicap: -1 });
    expect(field[7]).toEqual({ name: 'Hu', handicap: null });
    const p = makePairings(field, { size: 4, start: '8:00', interval: 9 });
    expect(p.map(g => g.names.length)).toEqual([4, 4]);
    expect(p.map(g => g.time)).toEqual(['8:00', '8:09']);
    expect(teeTimes('12:50', 2, 10)).toEqual(['12:50', '1:00']);
  });
  it('season points by place', () => {
    const rows = seasonStandings([{ results: [{ key: 'a', name: 'A', place: 1, payout: 50 }, { key: 'b', name: 'B', place: 2, payout: 0 }] }, { results: [{ key: 'b', name: 'B', place: 1, payout: 40 }] }]);
    expect(rows.map(r => [r.name, r.points, r.wins])).toEqual([['B', 180, 1], ['A', 100, 1]]);
  });
});

describe('computeTournament', () => {
  it('takes contest prizes off the top and adds skins to winnings', () => {
    const cfg = readConfig({ skins: { fee: 5, net: false }, contests: [{ id: 'c', type: 'ctp', holes: [2], prize: 10, winners: { 2: 'B' } }] });
    const v = computeTournament([card('A', [3, 3, 5, 4]), card('B', [4, 3, 4, 4], { roundId: 'r2' })], { format: 'gross', entryFee: 20, payouts: [1], config: cfg, final: true });
    expect(v.pot).toBe(30);
    // Tied at -1; B wins the countback (back half 8 v 9).
    expect(v.winnings.get('B')).toBe(45); // pot 30 + ctp 10 + 1 skin $5
    expect(v.winnings.get('A')).toBe(5);
    expect(recapText('Cup', 'gross', v, true)).toContain('B wins at −1');
  });
});
