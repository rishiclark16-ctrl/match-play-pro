import { describe, expect, test } from 'bun:test';
import {
  __resetBlockStore, blockUser, blockedIdsFor, loadBlockedUsers, reportContent, subscribeBlocked, unblockUser, withoutBlocked,
} from './moderation';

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

describe('one shared store', () => {
  test('a block tells every subscriber, and a failed load is retried', async () => {
    __resetBlockStore();
    let fail = true;
    const { client, calls } = fake((table) => (table === 'user_blocks' && fail ? { error: { code: '500' } } : { data: [{ blocked_id: 'old' }], error: null }));
    await loadBlockedUsers(client, 'me');
    expect(blockedIdsFor('me').size).toBe(0);
    fail = false;
    await loadBlockedUsers(client, 'me');
    await loadBlockedUsers(client, 'me');
    expect(calls.filter((c) => c.table === 'user_blocks' && c.op === 'select').length).toBe(2);
    let told = 0;
    const off = subscribeBlocked(() => { told++; });
    await blockUser(client, 'me', 'new');
    off();
    expect(told).toBe(1);
    expect([...blockedIdsFor('me')].sort().join()).toBe('new,old');
    expect(blockedIdsFor('someone-else').size).toBe(0);
  });
  test('signed out: nothing is sent', async () => {
    const { client, calls } = fake();
    expect((await reportContent(client, null, { targetType: 'profile', targetId: 'x', reason: 'spam' })).success).toBe(false);
    expect((await blockUser(client, null, 'x')).success).toBe(false);
    expect(calls.length).toBe(0);
  });
});
