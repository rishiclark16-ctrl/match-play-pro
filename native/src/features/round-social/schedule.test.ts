import { describe, expect, test } from 'bun:test';
import { hourLabel, scheduleCard, scheduleRound, teeAt, teeDays } from './schedule';

function fake(playersError: unknown = null) {
  const calls: { table: string; op: string; arg?: unknown }[] = [];
  const client = {
    from(table: string) {
      let op = '';
      const q: Record<string, unknown> = {};
      const step = (name: string) => (arg?: unknown) => { op = name; calls.push({ table, op: name, arg }); return q; };
      Object.assign(q, {
        insert: step('insert'), delete: step('delete'), select: () => q, single: () => q, eq: () => q,
        then: (ok: (v: unknown) => unknown) => ok(table === 'rounds' ? { data: { id: 'r1' }, error: null } : { error: playersError }),
      });
      return q;
    },
  };
  return { client: client as never, calls };
}
const now = new Date(2026, 0, 1, 12);
const input = {
  courseName: ' Harding Park ', courseId: '1', details: null, teeTime: teeAt(new Date(2026, 0, 3), 7, 40),
  me: { id: 'me', name: 'Sam', handicap: 8 }, friends: [{ id: 'j', name: 'Jack', handicap: null }],
};

describe('schedule a round', () => {
  test('30 days from today; 12-hour labels', () => {
    expect(teeDays(now).length).toBe(30);
    expect(teeDays(now)[0].getDate()).toBe(1);
    expect([hourLabel(5), hourLabel(12), hourLabel(19)].join()).toBe('5 AM,12 PM,7 PM');
  });
  test('no course card means 18 par 4s', () => {
    expect(scheduleCard(null).holeInfo.length).toBe(18);
  });
  test('writes a pending round and everyone invited', async () => {
    const { client, calls } = fake();
    expect((await scheduleRound(client, input, now)).success).toBe(true);
    const round = calls[0].arg as { status: string; course_name: string; tee_time: string };
    expect([round.status, round.course_name].join()).toBe('pending,Harding Park');
    expect(round.tee_time).toBe(input.teeTime.toISOString());
    expect((calls[1].arg as { order_index: number }[]).map((p) => p.order_index).join()).toBe('0,1');
  });
  test('refuses the past; removes the round if players fail', async () => {
    expect((await scheduleRound(fake().client, { ...input, teeTime: new Date(2025, 0, 1) }, now)).success).toBe(false);
    const f = fake({ code: '42501' });
    expect((await scheduleRound(f.client, input, now)).success).toBe(false);
    expect(f.calls.some((c) => c.table === 'rounds' && c.op === 'delete')).toBe(true);
  });
});
