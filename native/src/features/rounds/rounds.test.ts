import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { demoCompleteData } = await import('../scorecard/demo');
const { buildDashboard, shortName } = await import('./dashboardModel');
const { buildResults } = await import('../results/model');
const { filterRounds, groupByMonth, roundHref } = await import('./roundsModel');

const sum = (r: { cells: (number | null)[] }) => r.cells.reduce<number>((s, x) => s + (x ?? 0), 0);

describe('dashboard', () => {
  test('QA foursome: money equals settle-up (Sam +$22), zero-sum, out + in = total', () => {
    const data = demoCompleteData();
    const d = buildDashboard(data);
    const res = buildResults(data);
    for (const row of d.rows) expect(row.money).toBeCloseTo(res.totals.find(t => t.id === row.id)!.amount, 2);
    expect(d.rows.find(r => r.name.startsWith('Sam'))!.money).toBeCloseTo(22, 2);
    expect(d.rows.reduce((s, r) => s + r.money, 0)).toBeCloseTo(0, 2);
    for (const r of d.rows) { expect((r.out ?? 0) + (r.in ?? 0)).toBe(r.total); expect(sum(r)).toBe(r.total); }
    expect(d.holes.length).toBe(18);
    expect(d.parOut + (d.parIn ?? 0)).toBe(d.parTotal);
  });
  test('hole yardages add up', () => {
    const data = demoCompleteData();
    const holeInfo = data.round.holeInfo.map(h => ({ ...h, yardage: 100 + h.number }));
    const d = buildDashboard({ ...data, round: { ...data.round, holeInfo } });
    expect(d.yards!.cells[0]).toBe(101);
    expect((d.yards!.out ?? 0) + (d.yards!.in ?? 0)).toBe(d.yards!.total);
    const none = buildDashboard({ ...data, round: { ...data.round, holeInfo: holeInfo.map(h => ({ ...h, yardage: undefined })) } });
    expect(none.yards).toBeNull();
  });
  test('short names', () => { expect(shortName('Jack Turner')).toBe('Jack T.'); expect(shortName('Cher')).toBe('Cher'); });
});

describe('rounds list', () => {
  const rs = [
    { id: 'a', courseName: 'A', status: 'active', createdAt: '2026-12-20T10:00:00Z', holes: 18, playerNames: [], thru: 3 },
    { id: 'b', courseName: 'B', status: 'complete', createdAt: '2026-12-02T10:00:00Z', holes: 18, playerNames: [], thru: 18 },
    { id: 'c', courseName: 'C', status: 'complete', createdAt: '2026-11-02T10:00:00Z', holes: 9, playerNames: [], thru: 9 },
  ];
  test('filters', () => {
    expect(filterRounds(rs, 'live').map(r => r.id)).toEqual(['a']);
    expect(filterRounds(rs, 'finished').map(r => r.id)).toEqual(['b', 'c']);
    expect(filterRounds(rs, 'all').length).toBe(3);
  });
  test('months + hrefs', () => {
    expect(groupByMonth(rs).map(g => [g.title, g.rounds.length])).toEqual([['December 2026', 2], ['November 2026', 1]]);
    expect(roundHref(rs[0]).pathname).toBe('/round/[id]');
    expect(roundHref(rs[1]).pathname).toBe('/round/[id]/dashboard');
  });
});
