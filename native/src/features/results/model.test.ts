import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { demoCompleteData } = await import('../scorecard/demo');
const { goldenCases } = await import('../../engine/goldenRounds');
const { buildResults, resultsShareText } = await import('./model');

describe('results model', () => {
  test('QA foursome settles Sam +$22, zero-sum, settle rows balance', () => {
    const r = buildResults(demoCompleteData());
    const sam = r.totals.find(t => t.name.startsWith('Sam'))!;
    expect(sam.amount).toBeCloseTo(22, 2);
    expect(r.totals.reduce((s, t) => s + t.amount, 0)).toBeCloseTo(0, 2);
    const net = new Map<string, number>();
    for (const s of r.settle) { net.set(s.to, (net.get(s.to) ?? 0) + s.amount); net.set(s.from, (net.get(s.from) ?? 0) - s.amount); }
    for (const t of r.totals) expect(net.get(t.name) ?? 0).toBeCloseTo(t.amount, 2);
    expect(r.standings).toHaveLength(4);
    expect(r.winners.length).toBeGreaterThan(0);
    expect(r.games.length).toBeGreaterThan(0);
  });
  test('ghost money left off the settle-up', () => {
    const c = goldenCases().find(g => g.name === 'Ghost round')!;
    const r = buildResults({ round: c.round, players: c.players, scores: c.scores, presses: [], propBets: c.propBets ?? [], canScore: true });
    expect(r.settle.every(s => s.from !== 'Ghost' && s.to !== 'Ghost')).toBe(true);
    expect(r.standings.find(s => s.name === 'Ghost')).toBeUndefined();
    expect(r.ghostPot).toBeGreaterThan(0);
  });
  test('share text names the payments', () => {
    const t = resultsShareText(buildResults(demoCompleteData()));
    expect(t).toContain('Settle up:');
    expect(t).toContain('pays');
  });
});
