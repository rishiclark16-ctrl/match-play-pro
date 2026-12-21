import { describe, it, expect } from 'vitest';
import { cardsFromRounds, entrantKey } from './fromBoard';
import { buildLeaderboard } from './leaderboard';
import type { Player, Round, Score } from '@/types/golf';

const holeInfo = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));
const round = (id: string): Round => ({
  id, courseId: 'c', courseName: 'Course', holes: 9, strokePlay: true, matchPlay: false, handicapMode: 'auto',
  status: 'active', games: [], holeInfo, joinCode: 'X', createdAt: new Date(), presses: [], mixedTees: false, slope: 113,
} as Round);
const player = (id: string, roundId: string, name: string, handicap?: number, profileId?: string): Player =>
  ({ id, roundId, name, handicap, orderIndex: 0, profileId, isGhost: false } as Player);

describe('cards from rounds', () => {
  it('keys entrants by profile, else by name', () => {
    expect(entrantKey({ profileId: 'abc', name: 'X' })).toBe('u:abc');
    expect(entrantKey({ name: '  Jack   Tate ' })).toBe('n:jack tate');
  });

  it('builds a net leaderboard across two groups with full handicaps', () => {
    const rounds = [round('g1'), round('g2')];
    const players = [player('a', 'g1', 'Ann', 0), player('b', 'g2', 'Bob', 18), { ...player('z', 'g2', 'Ghost'), isGhost: true }];
    const scores: Score[] = [
      ...[1, 2, 3].map(h => ({ id: `a${h}`, roundId: 'g1', playerId: 'a', holeNumber: h, strokes: 4 })),
      ...[1, 2, 3].map(h => ({ id: `b${h}`, roundId: 'g2', playerId: 'b', holeNumber: h, strokes: 4 })),
    ];
    const cards = cardsFromRounds(rounds, players, scores);
    expect(cards).toHaveLength(2);
    // 18 index on 9 holes = 9 strokes, one a hole.
    expect(cards[1].strokes).toEqual(Array(9).fill(1));
    const lb = buildLeaderboard(cards, { format: 'net', entryFee: 0, payouts: [1] });
    expect(lb.map(s => [s.name, s.toPar, s.holesPlayed])).toEqual([['Bob', -3, 3], ['Ann', 0, 3]]);
  });
});
