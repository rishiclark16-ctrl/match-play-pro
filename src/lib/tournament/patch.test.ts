import { describe, it, expect } from 'vitest';
import { patchBoard } from './patch';
import type { TournamentBoard } from './api';

const board = {
  tournament: { id: 't' },
  rounds: [{ id: 'r1' }],
  players: [{ id: 'p1', roundId: 'r1' }, { id: 'p2', roundId: 'r1' }],
  scores: [{ id: 's1', roundId: 'r1', playerId: 'p1', holeNumber: 1, strokes: 4 }],
} as unknown as TournamentBoard;

describe('patchBoard (live score without a refetch)', () => {
  it('adds a new score', () => {
    const b = patchBoard(board, { op: 'INSERT', round_id: 'r1', id: 's2', player_id: 'p2', hole_number: 1, strokes: 5 })!;
    expect(b.scores).toHaveLength(2);
    expect(board.scores).toHaveLength(1); // cache object not mutated
  });
  it('replaces a corrected score', () => {
    const b = patchBoard(board, { op: 'UPDATE', round_id: 'r1', id: 's1', player_id: 'p1', hole_number: 1, strokes: 3 })!;
    expect(b.scores).toEqual([{ id: 's1', roundId: 'r1', playerId: 'p1', holeNumber: 1, strokes: 3 }]);
  });
  it('removes a deleted score, and ignores deleting one it never had', () => {
    expect(patchBoard(board, { op: 'DELETE', round_id: 'r1', player_id: 'p1', hole_number: 1 })!.scores).toEqual([]);
    expect(patchBoard(board, { op: 'DELETE', round_id: 'r1', player_id: 'p2', hole_number: 9 })).toBe(board);
  });
  it('asks for a refetch when it cannot patch', () => {
    expect(patchBoard(board, { round_id: 'r1' })).toBeNull(); // older trigger / round joined
    expect(patchBoard(board, { op: 'INSERT', round_id: 'r2', player_id: 'p9', hole_number: 1, strokes: 4 })).toBeNull(); // new group
    expect(patchBoard(board, { op: 'INSERT', round_id: 'r1', player_id: 'p1', hole_number: 2 })).toBeNull(); // no strokes
  });
});
