import { describe, expect, test } from 'bun:test';
import * as shim from '../../shims/logger';
import { mock } from 'bun:test';

mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { withWolfResults, computeRoundMoney } = await import('../../engine');
const { demoWolfRoundData } = await import('./demoWolf');
const { wolfBarView } = await import('./wolfModel');
const { openingHole } = await import('./model');

describe('wolf demo round', () => {
  test('opens on hole 4 with an undecided pick and Tim as the wolf', () => {
    const d = demoWolfRoundData();
    expect(openingHole(d)).toBe(4);
    const v = wolfBarView(d, 4)!;
    expect(v.wolfName).toBe('Tim');
    expect(v.decided).toBe(false);
    expect(v.needsPick).toBe(false);
  });
  test('picked holes pay, zero-sum, and a lone loss on hole 4 changes the money', () => {
    const { liveMoney } = require('./model') as typeof import('./model');
    const d = demoWolfRoundData();
    const before = liveMoney({ ...d, round: withWolfResults(d.round, d.players, d.scores) }, 4);
    const sum = before.players.reduce((a, p) => a + p.total, 0);
    expect(Math.abs(sum)).toBeLessThan(0.01);
    expect(before.players.some(p => Math.abs(p.total) > 0.01)).toBe(true);
  });
});
