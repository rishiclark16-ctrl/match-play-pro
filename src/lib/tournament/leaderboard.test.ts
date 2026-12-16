import { describe, it, expect } from 'vitest';
import { buildLeaderboard, payoutsFor, stablefordPoints } from './leaderboard';
import type { TournamentCard } from './types';

const pars = [4, 3, 5];
const card = (key: string, gross: (number | null)[], strokes = [0, 0, 0], roundId = 'r1'): TournamentCard =>
  ({ entrantKey: key, name: key, roundId, pars, gross, strokes });
const S = { entryFee: 0, payouts: [1] };

describe('tournament leaderboard', () => {
  it('ranks gross to par across groups, ties share a position', () => {
    const lb = buildLeaderboard([card('Ann', [4, 3, 4], undefined, 'r1'), card('Bob', [5, 3, 5], undefined, 'r2'), card('Cat', [5, 3, 5], undefined, 'r2')], { ...S, format: 'gross' });
    expect(lb.map(s => [s.name, s.position, s.toPar])).toEqual([['Ann', '1', -1], ['Bob', 'T2', 1], ['Cat', 'T2', 1]]);
  });

  it('compares players thru different holes by score to par', () => {
    const lb = buildLeaderboard([card('Ann', [3, null, null]), card('Bob', [4, 3, 4])], { ...S, format: 'gross' });
    expect(lb.map(s => [s.name, s.toPar, s.holesPlayed])).toEqual([['Ann', -1, 1], ['Bob', -1, 3]]);
    expect(lb[0].position).toBe('T1');
  });

  it('net uses handicap strokes; plus strokes add', () => {
    const lb = buildLeaderboard([card('Hi', [5, 4, 6], [1, 1, 1]), card('Plus', [4, 3, 4], [-1, 0, 0])], { ...S, format: 'net' });
    expect(lb.map(s => [s.name, s.toPar])).toEqual([['Hi', 0], ['Plus', 0]]);
  });

  it('adds every day for the same entrant', () => {
    const lb = buildLeaderboard([card('Ann', [4, 3, 5], undefined, 'd1'), card('Ann', [3, 3, 5], undefined, 'd2'), card('Bob', [4, 3, 5], undefined, 'd1')], { ...S, format: 'gross' });
    expect(lb[0]).toMatchObject({ name: 'Ann', holesPlayed: 6, gross: 23, toPar: -1 });
  });

  it('stableford ranks most points first', () => {
    expect(stablefordPoints(3, 4)).toBe(3);
    expect(stablefordPoints(7, 4)).toBe(0);
    const lb = buildLeaderboard([card('Ann', [5, 3, 5]), card('Bob', [4, 4, 4])], { ...S, format: 'stableford' });
    expect(lb.map(s => [s.name, s.points])).toEqual([['Bob', 6], ['Ann', 5]]);
  });

  it('players not started are last with no position and no money', () => {
    const lb = buildLeaderboard([card('Zed', [4, null, null]), card('Amy', [null, null, null])], { format: 'gross', entryFee: 10, payouts: [0.6, 0.4] });
    expect(lb.map(s => [s.name, s.position, s.payout])).toEqual([['Zed', '1', 20], ['Amy', '', 0]]);
  });
});

describe('payouts', () => {
  it('pays the pot exactly, ties split the places they cover', () => {
    const p = payoutsFor([{ place: 1 }, { place: 2 }, { place: 2 }, { place: 4 }], 100, [0.5, 0.3, 0.2]);
    expect(p).toEqual([50, 25, 25, 0]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('odd cents stay zero-sum', () => {
    const p = payoutsFor([{ place: 1 }, { place: 1 }, { place: 1 }], 100, [1]);
    expect(Math.round(p.reduce((a, b) => a + b, 0) * 100)).toBe(10000);
  });
});
