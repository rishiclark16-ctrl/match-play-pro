import { describe, expect, test } from 'bun:test';
import { deletePost, loadPosts, reactionToggler, saveReaction, sendPost, summarize, timeAgo, toggled } from './data';

function fake(reply: unknown = { error: null }) {
  const calls: [string, unknown][] = [];
  const q: Record<string, unknown> = {};
  const step = (name: string) => (...a: unknown[]) => { calls.push([name, a.length > 1 ? a : a[0]]); return q; };
  Object.assign(q, {
    select: step('select'), insert: step('insert'), delete: step('delete'), eq: step('eq'), order: step('order'), in: step('in'),
    then: (ok: (v: unknown) => unknown) => ok(reply),
  });
  return { client: { from: (t: string) => { calls.push(['from', t]); return q; } } as never, calls };
}

describe('round chat and comments', () => {
  test('each thread reads its own table and names unknown authors', async () => {
    const { client, calls } = fake({ data: [{ id: 'm', author_id: 'a', body: 'hi', created_at: 'd', profiles: null }], error: null });
    expect((await loadPosts(client, 'comments', 'r'))[0].authorName).toBe('Unknown');
    expect(calls[0]).toEqual(['from', 'round_comments']);
  });
  test('send trims; empty is refused; a non-player is told why', async () => {
    const a = fake();
    expect((await sendPost(a.client, 'chat', 'r', 'me', '  hi  ')).success).toBe(true);
    expect(a.calls[1]).toEqual(['insert', { round_id: 'r', author_id: 'me', body: 'hi' }]);
    expect((await sendPost(a.client, 'chat', 'r', 'me', '   ')).success).toBe(false);
    expect((await sendPost(fake({ error: { code: '42501' } }).client, 'chat', 'r', 'me', 'x')).error).toBe('Only players in this round can chat.');
  });
  test('delete is limited to my own', async () => {
    const a = fake();
    expect(await deletePost(a.client, 'chat', 'm', 'me')).toBe(true);
    expect(a.calls.some(([op, arg]) => op === 'eq' && String(arg) === 'author_id,me')).toBe(true);
  });
  test('time ago', () => {
    const now = Date.parse('2026-01-02T00:00:00Z');
    expect(timeAgo('2026-01-01T23:59:30Z', now)).toBe('now');
    expect(timeAgo('2026-01-01T23:00:00Z', now)).toBe('1h');
    expect(timeAgo('2025-12-30T00:00:00Z', now)).toBe('3d');
  });
});

describe('reactions', () => {
  const rows = [
    { round_id: 'r', user_id: 'a', reaction_type: 'respect' },
    { round_id: 'r', user_id: 'me', reaction_type: 'respect' },
    { round_id: 'other', user_id: 'me', reaction_type: 'fraud' },
  ];
  test('counts per round and marks mine', () => {
    expect(summarize(rows, 'r', 'me').map((s) => `${s.type}:${s.count}:${s.mine}`).join()).toBe('respect:2:true');
  });
  test('toggle removes mine, then adds it back', () => {
    const off = toggled(rows, 'r', 'me', 'respect');
    expect(summarize(off, 'r', 'me')[0].mine).toBe(false);
    expect(summarize(toggled(off, 'r', 'me', 'respect'), 'r', 'me')[0].count).toBe(2);
  });
  test('a duplicate insert counts as saved; other errors do not', async () => {
    expect(await saveReaction(fake({ error: { code: '23505' } }).client, 'r', 'me', 'fraud', true)).toBe(true);
    expect(await saveReaction(fake({ error: { code: '500' } }).client, 'r', 'me', 'fraud', true)).toBe(false);
  });
});

import { singleFlight as sf } from './data';
test('singleFlight drops a second call while the first runs', async () => {
  let calls = 0;
  let release!: () => void;
  const run = sf(async () => { calls++; await new Promise<void>((r) => { release = r; }); });
  const a = run(); const b = run();
  release(); await a; await b;
  expect(calls).toBe(1);
  const c = run(); release(); await c;
  expect(calls).toBe(2);
});

describe('quick taps', () => {
  function setup(results: boolean[] = []) {
    let rows: Parameters<typeof toggled>[0] = [];
    const saves: boolean[] = [];
    const tap = reactionToggler({
      read: () => rows,
      write: (next) => { rows = next(rows); },
      save: async (_r, _t, on) => { saves.push(on); return results.shift() ?? true; },
    });
    return { tap: () => tap('r', 'me', 'fraud'), rows: () => rows, saves };
  }
  test('a second tap before the first is saved undoes it, saved in order', async () => {
    const a = setup();
    const first = a.tap();
    expect(a.rows()).toHaveLength(1);
    const second = a.tap();
    expect(a.rows()).toHaveLength(0);
    await Promise.all([first, second]);
    expect(a.saves).toEqual([true, false]);
    expect(a.rows()).toHaveLength(0);
  });
  test('a failed save puts back what was last saved', async () => {
    const one = setup([false]);
    await one.tap();
    expect(one.rows()).toHaveLength(0);
    const secondFails = setup([true, false]);
    await Promise.all([secondFails.tap(), secondFails.tap()]);
    expect(secondFails.rows()).toHaveLength(1);
    const bothFail = setup([false, false]);
    await Promise.all([bothFail.tap(), bothFail.tap()]);
    expect(bothFail.rows()).toHaveLength(0);
  });
});
