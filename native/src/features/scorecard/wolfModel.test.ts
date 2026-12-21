import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';

mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { computeRoundMoney, withWolfResults } = await import('../../engine');
const { demoRoundData } = await import('./demo');
const { wolfBarView, gamesWithPick } = await import('./wolfModel');

function wolfRound() {
  const d = demoRoundData();
  const games = [{ id: 'w', type: 'wolf', stakes: 1, wolfPicks: [], carryover: false } as never];
  return { ...d, round: { ...d.round, games } };
}

describe('wolf pick bar model', () => {
  test('no wolf game: nothing', () => { expect(wolfBarView(demoRoundData(), 12)).toBeNull(); });
  test('scored holes without a pick are flagged; blind only before scores', () => {
    const d = wolfRound();
    const v = wolfBarView(d, 5)!;
    expect(v.decided).toBe(false);
    expect(v.needsPick).toBe(true);
    expect(v.blind.disabled).toBe(true);
    expect(v.partners).toHaveLength(3);
    expect(wolfBarView(d, 12)!.blind.disabled).toBe(false);
  });
  test('a saved pick is decided and pays through the money engine, zero-sum', () => {
    const d = wolfRound();
    const v = wolfBarView(d, 5)!;
    const games = gamesWithPick(d.round.games, v, 5, v.lone);
    const round = withWolfResults({ ...d.round, games }, d.players, d.scores);
    const after = wolfBarView({ ...d, round }, 5)!;
    expect(after.decided).toBe(true);
    expect(after.lone.selected).toBe(true);
    expect(after.needsPick).toBe(false);
    const m = computeRoundMoney({ round, players: d.players, scores: d.scores, propBets: [], presses: [] });
    let sum = 0;
    for (const p of d.players) sum += m.totals.get(p.id) ?? 0;
    expect(Math.abs(sum)).toBeLessThan(0.01);
  });
});
