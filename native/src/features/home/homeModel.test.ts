import { describe, expect, test } from 'bun:test';
import { homeCounts, splitHome, roundMeta } from './homeModel';
import type { RoundSummary } from '../../data';

const r = (id: string, status: string, thru = 0): RoundSummary => ({
  id, courseName: 'Sonoma', status, createdAt: '2026-12-01T10:00:00Z', holes: 18, playerNames: ['Sam', 'Tim'], thru,
});

describe('splitHome', () => {
  test('first live round is the hero', () => {
    const s = splitHome([r('a', 'active', 7), r('b', 'active'), r('c', 'complete')]);
    expect(s.live?.id).toBe('a');
    expect(s.recent.map(x => x.id)).toEqual(['b', 'c']);
  });
  test('no live round', () => {
    expect(splitHome([r('c', 'complete')]).live).toBeNull();
  });
  test('meta', () => {
    expect(roundMeta(r('a', 'active', 7))).toBe('Thru 7 of 18 · 2 players');
    expect(roundMeta(r('a', 'active'))).toBe('Not started · 2 players');
    expect(roundMeta(r('c', 'complete'))).toContain('18 holes · 2 players');
  });
});

describe('homeCounts', () => {
  const r = (id: string, status: string) => ({ id, status }) as Parameters<typeof homeCounts>[0][number];
  test('hidden until there is something to count', () => {
    expect(homeCounts([], new Set(), 0)).toBeNull();
    expect(homeCounts([], new Set(), 1)).toEqual({ active: 0, watching: 1, rounds: 0 });
  });
  test('Active and Rounds count only rounds I made; Rounds stops at 20', () => {
    expect(homeCounts([r('a', 'active'), r('b', 'active'), r('c', 'complete')], new Set(['a', 'c']), 2))
      .toEqual({ active: 1, watching: 2, rounds: 2 });
    expect(homeCounts([r('a', 'complete')], new Set(Array.from({ length: 30 }, (_, i) => `${i}`)), 0)?.rounds).toBe(20);
  });
});
