import { describe, expect, test } from 'bun:test';
import { balancesOf, headToHead, minimumSettlements, payUrl, roundHistory, type Entry } from './ledger';
import { updateGroup } from './manage';

const entry = (roundId: string, profileId: string, amount: number, date = '2026-01-01'): Entry =>
  ({ id: `${roundId}-${profileId}`, roundId, profileId, amount, games: {}, courseName: null, date });
const entries = [entry('r1', 'a', 20), entry('r1', 'b', -20), entry('r2', 'a', 0.1, '2026-02-01'), entry('r2', 'c', -0.1, '2026-02-01')];

describe('group tab', () => {
  test('a payment reduces the debt', () => {
    const b = balancesOf(entries, [{ from: 'b', to: 'a', amount: 5 }], { a: 'A', b: 'B', c: 'C' });
    expect(b.map((x) => `${x.name}:${x.net}:${x.rounds}`).join()).toBe('A:15.1:2,C:-0.1:1,B:-15:1');
  });
  test('recording the minimum payments zeroes everyone', () => {
    const plan = minimumSettlements(balancesOf(entries, [], {}));
    expect(plan.length).toBe(2);
    expect(balancesOf(entries, plan, {}).every((b) => b.net === 0)).toBe(true);
  });
  test('head to head counts rounds with a winner and a loser', () => {
    expect(headToHead(entries, 'a', 'b')).toEqual({ wins: 1, losses: 0, net: 20 });
    expect(headToHead(entries, 'b', 'c')).toEqual({ wins: 0, losses: 0, net: 0 });
  });
  test('history newest first', () => {
    expect(roundHistory(entries, {}).map((r) => r.roundId).join()).toBe('r2,r1');
  });
  test('pay links', () => {
    expect(payUrl('cash', 'A', 5)).toBe(null);
    expect(payUrl('venmo', 'Jack T', 5)).toBe('venmo://paycharge?txn=pay&recipients=Jack%20T&amount=5.00&note=Golf%20%E2%80%93%20Jack%20T');
  });
});

describe('edit group', () => {
  test('a failed insert puts the old members back and invites nobody', async () => {
    const inserts: unknown[] = [];
    let pushed = 0;
    const old = [{ group_id: 'g', profile_id: 'me', guest_name: null, guest_handicap: null, order_index: 0 }];
    const client = {
      from() {
        let op = '';
        const q = {
          update: () => { op = 'update'; return q; }, select: () => { op = 'select'; return q; }, delete: () => { op = 'delete'; return q; },
          insert: (rows: unknown) => { op = 'insert'; inserts.push(rows); return q; }, eq: () => q,
          then: (ok: (v: unknown) => unknown) => ok(op === 'select' ? { data: old, error: null } : { error: op === 'insert' && inserts.length === 1 ? { message: 'x' } : null }),
        };
        return q;
      },
      functions: { invoke: () => { pushed++; return Promise.resolve(); } },
    };
    const r = await updateGroup(client as never, 'me', 'g', { name: 'X', description: null, members: [{ profileId: 'me' }, { profileId: 'b' }] });
    expect(r.success).toBe(false);
    expect(inserts.length).toBe(2);
    expect(inserts[1]).toEqual(old);
    expect(pushed).toBe(0);
  });
});
