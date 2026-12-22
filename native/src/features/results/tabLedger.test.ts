import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { demoCompleteData } = await import('../scorecard/demo');
const { buildResults } = await import('./model');
const { addRoundToTab, loadTabGroups } = await import('./tabLedger');

/** Chainable fake: every builder call returns itself; awaiting gives the table's reply. */
function fake(replies: Record<string, { data?: unknown; error?: unknown }>) {
  const upserts: unknown[] = [];
  const pushes: Record<string, unknown>[] = [];
  const from = (table: string) => {
    const q: any = {};
    for (const m of ['select', 'eq', 'in', 'order', 'maybeSingle']) q[m] = () => q;
    q.upsert = (rows: unknown) => { upserts.push(rows); return q; };
    q.then = (res: (v: unknown) => unknown) => res({ data: null, error: null, ...replies[table] });
    return q;
  };
  const functions = { invoke: async (_: string, o: { body: Record<string, unknown> }) => { pushes.push(o.body); } };
  return { client: { from, functions }, upserts, pushes };
}

const data = demoCompleteData();
const args = { roundId: 'r1', groupId: 'g1', courseName: 'Sonoma', settlements: buildResults(data).settlements, players: data.players };

describe('group tab', () => {
  test('writes zero-sum entries and pushes to those who owe', async () => {
    const f = fake({ rounds: { data: { created_by: 'u-sam' } } });
    const r = await addRoundToTab(f.client, args);
    expect(r.ok).toBe(true);
    const rows = f.upserts[0] as { profile_id: string; amount: number; group_id: string }[];
    expect(rows.reduce((s, x) => s + x.amount, 0)).toBeCloseTo(0, 2);
    expect(rows.find(x => x.profile_id === 'u-sam')!.amount).toBe(22);
    expect(f.pushes[0].profileIds).toEqual(rows.filter(x => x.amount < 0).map(x => x.profile_id));
  });
  test('a failed write says so and sends no push', async () => {
    const f = fake({ rounds: { data: { created_by: 'u-sam' } }, group_ledger_entries: { error: { message: 'rls' } } });
    expect((await addRoundToTab(f.client, args)).ok).toBe(false);
    expect(f.pushes).toHaveLength(0);
  });
  test('groups come with member counts', async () => {
    const f = fake({ golf_groups: { data: [{ id: 'g1', name: 'Saturday' }] }, group_members: { data: [{ group_id: 'g1' }, { group_id: 'g1' }] } });
    expect(await loadTabGroups(f.client, 'u-sam')).toEqual([{ id: 'g1', name: 'Saturday', members: 2 }]);
  });
});
