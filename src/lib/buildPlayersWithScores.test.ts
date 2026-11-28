import { describe, it, expect } from 'vitest';
import { buildPlayersWithScores } from './buildPlayersWithScores';
import { calculateSkins } from './games/skins';
import { gameIsNet } from './games/net';
import type { Round, Player, Score, HoleInfo } from '@/types/golf';

const holeInfo: HoleInfo[] = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));

function round(games: Round['games']): Round {
  return {
    id: 'r1', courseName: 'Test', holes: 18, status: 'complete', createdAt: new Date(),
    holeInfo, slope: 113, games,
  } as Round;
}

const four: Player[] = [
  { id: 'a', roundId: 'r1', name: 'Al', handicap: 0, orderIndex: 0 },
  { id: 'b', roundId: 'r1', name: 'Bo', handicap: 18, orderIndex: 1 },
  { id: 'c', roundId: 'r1', name: 'Cy', handicap: 9, orderIndex: 2 },
  { id: 'd', roundId: 'r1', name: 'Di', orderIndex: 3 },
];

// Settle-up used to build players without per-hole strokes, so every net game except
// singles match play was settled gross at the end while the scorecard showed it net.
describe('buildPlayersWithScores (shared by the scorecard and settle-up)', () => {
  it('gives every player with a handicap their strokes per hole', () => {
    const ps = buildPlayersWithScores(round([]), four, []);
    expect(ps.find(p => p.id === 'b')!.strokesPerHole!.get(1)).toBe(1);
    expect(ps.find(p => p.id === 'c')!.strokesPerHole!.get(9)).toBe(1);
    expect(ps.find(p => p.id === 'c')!.strokesPerHole!.get(10)).toBe(0);
    expect(ps.find(p => p.id === 'd')!.strokesPerHole).toBeUndefined();
  });

  it('a net skin goes to the player whose stroke wins the hole', () => {
    // Hole 1 (stroke index 1): Al 4, Bo 5 gross; Bo gets a stroke, so 4 net: tied.
    // Hole 2: Al 4, Bo 4 gross; Bo nets 3 and wins the skin.
    const scores: Score[] = [
      { id: 's1', playerId: 'a', holeNumber: 1, strokes: 4 },
      { id: 's2', playerId: 'b', holeNumber: 1, strokes: 5 },
      { id: 's3', playerId: 'a', holeNumber: 2, strokes: 4 },
      { id: 's4', playerId: 'b', holeNumber: 2, strokes: 4 },
    ] as Score[];
    const two = four.slice(0, 2);
    const ps = buildPlayersWithScores(round([{ id: 'g', type: 'skins', stakes: 1, useNet: true }]), two, scores);
    const strokes = new Map(ps.map(p => [p.id, p.strokesPerHole!]));
    const net = calculateSkins(scores, two, 2, 1, false, strokes);
    const gross = calculateSkins(scores, two, 2, 1, false, undefined);
    expect(net.results.find(r => r.holeNumber === 2)?.winnerId).toBe('b');
    expect(gross.results.find(r => r.holeNumber === 1)?.winnerId).toBe('a');
  });

  it('net or gross is the game flag; rounds without it stay gross', () => {
    expect(gameIsNet({ useNet: true })).toBe(true);
    expect(gameIsNet({ useNet: false })).toBe(false);
    expect(gameIsNet({})).toBe(false);
    expect(gameIsNet(undefined)).toBe(false);
  });
});
