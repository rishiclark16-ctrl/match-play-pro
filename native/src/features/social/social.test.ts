import { describe, expect, test } from 'bun:test';
import { nameSearchFilter, relationWith } from './friends';
import { mapFeed } from './feed';
import { balancesOf, roundHistory } from './groups';
import { __resetBlockStore, blockUser, blockedIdsFor, loadBlockedUsers, reportContent, unblockUser, withoutBlocked } from './moderation';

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

/** A stand-in client that records calls and returns `reply`. */
function fake(reply: (table: string, op: string) => { data?: unknown; error?: unknown } = () => ({ error: null })) {
  const calls: { table: string; op: string; arg?: unknown }[] = [];
  const client = {
    from(table: string) {
      let op = '';
      const q: Record<string, unknown> = {};
      const start = (name: string) => (arg?: unknown) => { op = name; calls.push({ table, op: name, arg }); return q; };
      Object.assign(q, {
        select: start('select'), insert: start('insert'), delete: start('delete'),
        eq: () => q, or: (arg: string) => { calls.push({ table, op: 'or', arg }); return q; },
        then: (ok: (v: unknown) => unknown) => ok(reply(table, op)),
      });
      return q;
    },
  };
  return { client: client as never, calls };
}

describe('moderation', () => {
  test('a repeat report is a success', async () => {
    const { client } = fake(() => ({ error: { code: '23505' } }));
    const r = await reportContent(client, 'me', { targetType: 'feed_round', targetId: 'r', reason: 'spam' });
    expect(r.success && r.alreadyReported).toBe(true);
  });
  test('details are trimmed and capped', async () => {
    const { client, calls } = fake();
    await reportContent(client, 'me', { targetType: 'profile', targetId: 'x', reason: 'other', details: `  ${'a'.repeat(600)} ` });
    expect((calls[0].arg as { details: string }).details.length).toBe(500);
  });
  test('block deletes the friendship and hides content; unblock restores', async () => {
    __resetBlockStore();
    const { client, calls } = fake(() => ({ data: [], error: null }));
    await loadBlockedUsers(client, 'me');
    expect((await blockUser(client, 'me', 'x')).success).toBe(true);
    expect(calls.some((c) => c.table === 'friendships' && c.op === 'delete')).toBe(true);
    expect(withoutBlocked([{ by: 'x' }, { by: 'y' }], blockedIdsFor('me'), (i) => i.by).length).toBe(1);
    await unblockUser(client, 'me', 'x');
    expect(blockedIdsFor('me').size).toBe(0);
  });
  test('cannot block yourself; a failed block changes nothing', async () => {
    __resetBlockStore();
    expect((await blockUser(fake().client, 'me', 'me')).success).toBe(false);
    expect((await blockUser(fake(() => ({ error: { code: '42501' } })).client, 'me', 'x')).success).toBe(false);
    expect(blockedIdsFor('me').size).toBe(0);
  });
});
