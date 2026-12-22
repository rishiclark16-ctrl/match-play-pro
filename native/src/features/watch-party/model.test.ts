import { describe, expect, test } from 'bun:test';
import { canView, chatRows, eligibility, mapMessages, watchScores } from './model';

const m = (id: string, author: string, at: string, post = false) => ({ id, author_id: author, author_name: author, body: id, is_post_reveal: post, is_player: false, created_at: at });

describe('watch party model', () => {
  test('who can watch', () => {
    expect(eligibility({ friend: true, isPlayer: false, complete: false })).toBe(true);
    expect(eligibility({ friend: true, isPlayer: true, complete: false })).toBe(false);
    expect(eligibility({ friend: false, isPlayer: true, complete: true })).toBe(true);
    expect(canView({ eligible: false, complete: true })).toBe(true);
    expect(canView({ eligible: false, complete: false })).toBe(false);
  });

  test('grouping and dividers', () => {
    const rows = chatRows(mapMessages([
      m('1', 'a', '2026-01-01T10:00:00Z'), m('2', 'a', '2026-01-01T10:01:00Z'),
      m('3', 'b', '2026-01-01T10:02:00Z'), m('4', 'a', '2026-01-01T11:00:00Z', true),
    ]), 'b');
    expect(rows.map(r => r.showSender)).toEqual([true, false, true, true]);
    expect(rows.map(r => r.divider)).toEqual(['During the round', null, null, 'After the round']);
    expect(rows.map(r => r.self)).toEqual([false, false, true, false]);
  });

  test('scores to par', () => {
    const round = { holeInfo: [{ number: 1, par: 4, handicap: 1 }, { number: 2, par: 3, handicap: 2 }] } as never;
    const r = watchScores(round, [{ id: 'p', name: 'P' } as never], [{ playerId: 'p', holeNumber: 1, strokes: 5 }, { playerId: 'p', holeNumber: 2, strokes: 2 }] as never);
    expect(r.rows[0]).toEqual({ id: 'p', name: 'P', strokes: 7, thru: 2, toPar: 0 });
    expect(r.currentHole).toBe(2);
  });
});
