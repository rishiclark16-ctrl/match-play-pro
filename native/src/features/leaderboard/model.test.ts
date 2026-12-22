import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { demoCompleteData, demoRoundData } = await import('../scorecard/demo');
const { buildBoard, gameCards, leaderHeadline, scoreMix, standings, toParText } = await import('./model');

describe('leaderboard model', () => {
  const live = demoRoundData();
  const board = buildBoard(live);

  test('standings are ordered by to-par with shared positions', () => {
    const rows = standings(board.money.players, 'gross');
    expect(rows.length).toBe(4);
    for (let i = 1; i < rows.length; i++) expect(rows[i].toPar >= rows[i - 1].toPar).toBe(true);
    expect(rows[0].isLeader).toBe(true);
    expect(rows[0].position.endsWith('1')).toBe(true);
    expect(leaderHeadline(rows) === null).toBe(false);
    expect(rows.every(r => r.thru === 11)).toBe(true);
  });

  test('players with no scores are last and unranked', () => {
    const empty = buildBoard({ ...live, scores: [] });
    const rows = standings(empty.money.players, 'net');
    expect(rows.map(r => r.position)).toEqual(['–', '–', '–', '–']);
    expect(leaderHeadline(rows)).toBe(null);
  });

  test('game cards carry the engine money, zero-sum', () => {
    const done = demoCompleteData();
    const complete = buildBoard({ ...done, round: { ...done.round, status: 'complete' } });
    const cards = gameCards(done, complete);
    expect(cards.map(c => c.key)).toEqual(['match', 'sixes']);
    expect(cards[0].title).toBe('Best ball match');
    for (const c of cards) expect(Math.round(c.lines.reduce((s, l) => s + l.amount, 0) * 100)).toBe(0);
    const sam = cards.reduce((s, c) => s + c.lines[0].amount, 0);
    expect(sam).toBe(22);
  });

  test('mix and to-par text', () => {
    expect(scoreMix(live).total).toBe(44);
    expect([toParText(0), toParText(3), toParText(-2)]).toEqual(['E', '+3', '−2']);
  });
});
