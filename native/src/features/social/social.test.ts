import { describe, expect, test } from 'bun:test';
import { nameSearchFilter, relationWith } from './friends';
import { mapFeed } from './feed';
import { balancesOf, roundHistory } from './groups';

describe('friends', () => {
  test('relation in both directions', () => {
    const rows = [
      { id: 'a', user_id: 'me', friend_id: 'x', status: 'accepted' },
      { id: 'b', user_id: 'y', friend_id: 'me', status: 'pending' },
      { id: 'c', user_id: 'me', friend_id: 'z', status: 'pending' },
    ];
    expect(relationWith(rows, 'me', 'x').status).toBe('friends');
    expect(relationWith(rows, 'me', 'y').status).toBe('pending_received');
    expect(relationWith(rows, 'me', 'z').status).toBe('pending_sent');
    expect(relationWith(rows, 'me', 'q').status).toBe('none');
    expect(relationWith(rows, 'me', 'me').status).toBe('self');
  });
  test('search filter trims, strips or-syntax and adds phone digits', () => {
    expect(nameSearchFilter(' a ')).toBe(null);
    expect(nameSearchFilter('  Jack),id.neq.0 ')).toBe('full_name.ilike.%Jackid.neq.0%,email.ilike.Jackid.neq.0%');
    expect(nameSearchFilter('555-1234')).toBe('full_name.ilike.%555-1234%,email.ilike.555-1234%,phone.ilike.%5551234%');
  });
});

describe('feed', () => {
  test('totals, ghosts out, lowest first', () => {
    const [item] = mapFeed(
      [{ round_id: 'r', course_name: 'C', completed_at: 'd', creator_id: 'x', creator_name: null, games: [{ type: 'skins' }, { type: 'skins' }] }],
      [
        { id: 'p1', round_id: 'r', profile_id: 'x', name: 'A', is_ghost: false },
        { id: 'p2', round_id: 'r', profile_id: null, name: 'B', is_ghost: false },
        { id: 'g', round_id: 'r', profile_id: null, name: 'Ghost', is_ghost: true },
      ],
      [{ round_id: 'r', player_id: 'p1', strokes: 5 }, { round_id: 'r', player_id: 'p2', strokes: 4 }, { round_id: 'r', player_id: 'g', strokes: 1 }],
      [{ id: 'r', holes: 9 }],
    );
    expect(item.scores.map((s) => s.name).join()).toBe('B,A');
    expect(item.games.join()).toBe('skins');
    expect(item.holes).toBe(9);
    expect(item.creatorName).toBe('A golfer');
  });
});

describe('group ledger', () => {
  const entries = [
    { roundId: 'r1', profileId: 'a', amount: 20, courseName: 'C1', date: '2026-01-01' },
    { roundId: 'r1', profileId: 'b', amount: -20, courseName: 'C1', date: '2026-01-01' },
    { roundId: 'r2', profileId: 'a', amount: 0.1, courseName: null, date: '2026-02-01' },
  ];
  test('balances match the web signs', () => {
    const b = balancesOf(entries, [{ from: 'b', to: 'a', amount: 5, date: '' }], { a: 'A', b: 'B' });
    expect(b.map((x) => `${x.name}:${x.net}:${x.rounds}`).join()).toBe('A:25.1:2,B:-25:1');
  });
  test('history newest first', () => {
    expect(roundHistory(entries, {}).map((r) => r.roundId).join()).toBe('r2,r1');
  });
});
