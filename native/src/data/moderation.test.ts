import { describe, expect, test } from 'bun:test';
import { blockUser, fileReport, withoutBlocked, type ModerationDb } from './moderation';

function fake(errors: Record<string, unknown> = {}) {
  const calls: [string, string, unknown][] = [];
  const db: ModerationDb = {
    from: (t: string) => ({
      insert: (row: unknown) => { calls.push([t, 'insert', row]); return Promise.resolve({ error: errors[t] ?? null }); },
      delete: () => ({ or: (f: string) => { calls.push([t, 'delete', f]); return Promise.resolve({ error: null }); } }),
    }),
  };
  return { db, calls };
}

describe('moderation', () => {
  test('report trims details; a repeat counts as sent', async () => {
    const a = fake();
    expect((await fileReport(a.db, 'me', { targetType: 'watch_party_message', targetId: 'm1', targetUserId: 'u', reason: 'spam', details: '  x  ' })).success).toBe(true);
    expect((a.calls[0][2] as { details: string }).details).toBe('x');
    const b = fake({ content_reports: { code: '23505' } });
    const r = await fileReport(b.db, 'me', { targetType: 'watch_party_message', targetId: 'm1', reason: 'spam' });
    expect(r).toEqual({ success: true, alreadyReported: true });
  });

  test('block removes the friendship both ways; never yourself', async () => {
    const a = fake();
    expect((await blockUser(a.db, 'me', 'u2')).success).toBe(true);
    expect(a.calls.map(c => c[0])).toEqual(['user_blocks', 'friendships']);
    expect((await blockUser(a.db, 'me', 'me')).success).toBe(false);
    expect((await blockUser(fake({ user_blocks: { code: '500' } }).db, 'me', 'u2')).success).toBe(false);
  });

  test('withoutBlocked', () => {
    expect(withoutBlocked([{ a: 'x' }, { a: 'y' }], new Set(['x']), i => i.a)).toEqual([{ a: 'y' }]);
  });
});
