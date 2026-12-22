import { describe, expect, test } from 'bun:test';
import { buildRoundSummaries } from './roundSummary';

describe('buildRoundSummaries thru', () => {
  test('ghost pre-filled scores do not count toward thru', () => {
    const rounds = [{ id: 'r', course_name: 'C', status: 'active', created_at: '2026-01-01', holes: 18 }];
    const players = [
      { id: 'p1', round_id: 'r', name: 'Sam', order_index: 0 },
      { id: 'g', round_id: 'r', name: 'Ghost', order_index: 1, is_ghost: true },
    ];
    const scores = [
      { round_id: 'r', hole_number: 2, player_id: 'p1' },
      ...Array.from({ length: 18 }, (_, i) => ({ round_id: 'r', hole_number: i + 1, player_id: 'g' })),
    ];
    expect(buildRoundSummaries(rounds, players, scores)[0].thru).toBe(2);
  });
});
