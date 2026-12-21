import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';

// bun test resolves web files with the web tsconfig, so swap the web logger
// (which loads Sentry/Capacitor) for the native shim, as Metro and `bun run` do.
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { computeRoundMoney } = await import('../../engine');
const { demoCompleteData, demoRoundData } = await import('./demo');
const { firstScore, formatToPar, holeView, liveMoney, openingHole, shortName, stepScore } = await import('./model');

describe('scorecard model', () => {
  test('opens on the first unscored hole', () => {
    expect(openingHole(demoRoundData())).toBe(12);
    expect(openingHole(demoCompleteData())).toBe(18);
  });
  test('stepper starts at par, then steps and clamps', () => {
    expect(firstScore(4, 1)).toBe(5);
    expect(stepScore(null, 1, 3, 0)).toBe(3);
    expect(stepScore(null, 1, 4, 1)).toBe(4); // first + on an empty hole = par, even with a stroke
    expect(stepScore(null, -1, 3, 0)).toBeNull();
    expect(stepScore(4, 1, 4, 0)).toBe(5);
    expect(stepScore(1, -1, 4, 0)).toBeNull(); // below 1 clears
    expect(stepScore(15, 1, 4, 0)).toBe(15);
  });
  test('hole view: par, yards, SI, strokes received', () => {
    const v = holeView(demoRoundData(), 5);
    expect(v.par).toBe(4); expect(v.si).toBe(1); expect(v.yards).toBe(445);
    const tim = v.rows.find(r => r.name === 'Tim Shaw')!;
    expect(tim.strokes).toBeGreaterThanOrEqual(1);
    expect(v.rows.find(r => r.name === 'Sam Carter')!.mark).toBe('bogey');
    expect(v.complete).toBe(true);
    expect(holeView(demoRoundData(), 12).complete).toBe(false);
  });
  test('money strip equals computeRoundMoney (live and final)', () => {
    for (const [data, hole] of [[demoRoundData(), 12], [demoRoundData(), 3], [demoCompleteData(), 18]] as const) {
      const live = liveMoney(data, hole);
      const ref = computeRoundMoney({ round: data.round, players: data.players, scores: data.scores, presses: [], propBets: [], throughHole: live.throughHole });
      for (const p of live.players) expect(p.total).toBe(ref.totals.get(p.id) ?? 0);
      expect(live.players.reduce((s, p) => s + p.total, 0)).toBeCloseTo(0, 6);
    }
    // Looking back at hole 3 still shows money through hole 11.
    expect(liveMoney(demoRoundData(), 3).throughHole).toBe(11);
  });
  test('complete demo round: Sam +$22', () => {
    const m = liveMoney(demoCompleteData(), 18);
    const sam = m.players.find(p => p.name === 'Sam Carter')!;
    expect(m.final).toBe(true);
    expect(sam.total).toBe(22); expect(sam.label).toBe('+$22');
    expect(Object.fromEntries(m.players.map(p => [p.id, p.total]))).toEqual({ p1: 22, p2: 18, p3: -14, p4: -26 });
    expect(sam.lines.map(l => l.game).sort()).toEqual(['Match', 'Sixes']);
  });
  test('formatting', () => {
    expect(formatToPar(0)).toBe('E'); expect(formatToPar(3)).toBe('+3'); expect(formatToPar(-1)).toBe('−1');
    expect(shortName('Jack Turner')).toBe('Jack T.'); expect(shortName('Sam')).toBe('Sam');
  });
});
